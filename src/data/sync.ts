// Local-first sync (TSD "Sync and conflicts"): writes land in Dexie and the outbox (outbox.ts);
// this loop pushes the outbox through push_changes, resolves rejections, then pulls every table
// with pull_changes. Triggers: start, focus, reconnect, Realtime, local writes and a timer.
import { db, type Conflict, type OutboxEntry, type Row } from './db'
import { supabase } from './supabase'
import { currentUserId, today, useSession } from './session'
import { friendlyError } from './errors'
import { entryBudgetId, keyOf, moveToConflicts, onLocalWrite, putPulled, requeue, writeMany } from './outbox'
import { toast } from '../ui/Toast'
import { periodFor, prevPeriod, type PaydayRule } from '../domain/period'
import { chargesBetween } from '../domain/schedule'
import type { Budget, BudgetMember, BudgetPayday, Carry, Subscription, Transaction } from './types'

export const SYNC_TABLES = ['budget_members', 'profiles', 'categories', 'budgets', 'budget_paydays',
  'budget_invites', 'budget_amounts', 'subscriptions', 'transactions', 'carries', 'incomes', 'notices'] as const
export type SyncTable = (typeof SYNC_TABLES)[number]
const BUDGET_TABLES = ['budget_paydays', 'budget_invites', 'budget_amounts', 'subscriptions', 'transactions', 'carries'] as const
const PAGE = 1000

type PullResult = { rows: Record<string, unknown>[]; watermark: string }

async function pullTable(t: SyncTable): Promise<number> {
  if (!supabase) return 0
  const key = `since:${t}`
  const since = ((await db.meta.get(key))?.value as string | undefined) ?? '0'
  let afterXid: string | null = null
  let afterSeq: number | null = null
  let watermark: string | null = null
  let n = 0
  for (;;) {
    const { data, error } = await supabase.rpc('pull_changes', { tbl: t, since, after_xid: afterXid, after_seq: afterSeq, lim: PAGE })
    if (error) throw error
    const res = data as PullResult
    watermark ??= res.watermark
    // A row with a newer local edit still waiting in the outbox keeps the local version
    await putPulled(t, res.rows)
    n += res.rows.length
    if (res.rows.length < PAGE) break
    const last = res.rows[res.rows.length - 1]
    afterXid = String(last.server_xid)
    afterSeq = Number(last.server_seq)
  }
  await db.meta.put({ key, value: watermark })
  return n
}

/** Budgets the current user is an active member of, per local data. */
async function activeBudgetIds(me: string): Promise<Set<string>> {
  const rows = (await db.budget_members.where('user_id').equals(me).toArray()) as unknown as BudgetMember[]
  return new Set(rows.filter((m) => !m.removed_at).map((m) => m.budget_id))
}

/** A removed member keeps no rows of that budget on the device (TSD: membership loss). Writes
 *  still waiting for it move to conflicts, where the person can copy them elsewhere. */
async function purgeBudget(budgetId: string, me: string) {
  const name = ((await db.budgets.get(budgetId)) as unknown as Budget | undefined)?.name ?? null
  const waiting = (await db.outbox.toArray()).filter((e) => entryBudgetId(e) === budgetId)
  for (const e of waiting) await moveToConflicts(e, { reason: 'removed', budget_id: budgetId, budget_name: name })
  // An owner only loses their membership by deleting the budget (0008); a member may be removed or the budget deleted
  const mine = (await db.budget_members.get([budgetId, me])) as unknown as BudgetMember | undefined
  const what = mine?.role === 'owner' ? `${name} was deleted.` : `${name} is no longer shared with you.`
  if (name) toast(waiting.length ? `${what} ${waiting.length} unsaved change${waiting.length === 1 ? '' : 's'} moved to Conflicts.` : what)
  await db.transaction('rw', ['budgets', 'budget_members', ...BUDGET_TABLES], async () => {
    await db.budgets.delete(budgetId)
    for (const t of BUDGET_TABLES) await db.table(t).where('budget_id').equals(budgetId).delete()
    const others = (await db.budget_members.where('budget_id').equals(budgetId).toArray()) as unknown as BudgetMember[]
    await db.budget_members.bulkDelete(others.filter((m) => m.user_id !== me).map((m) => [m.budget_id, m.user_id]) as never[])
  })
}

export const rulesOf = (paydays: BudgetPayday[]): PaydayRule[] => paydays
  .filter((p) => !p.deleted_at)
  .map((p) => ({ effectiveFrom: p.effective_from, paydayDay: p.payday_day, toFriday: p.to_friday }))

/** Asks the server to close every ended period that has no carries row yet. */
async function closeEndedPeriods(me: string): Promise<boolean> {
  if (!supabase) return false
  const ids = await activeBudgetIds(me)
  let closed = false
  for (const id of ids) {
    const b = (await db.budgets.get(id)) as unknown as Budget | undefined
    if (!b || b.archived_at) continue
    const rules = rulesOf((await db.budget_paydays.where('budget_id').equals(id).toArray()) as unknown as BudgetPayday[])
    if (!rules.length) continue
    const prev = prevPeriod(periodFor(today(), rules), rules)
    if (prev.start < b.first_period_start) continue
    const carries = (await db.carries.where('budget_id').equals(id).toArray()) as unknown as Carry[]
    if (carries.some((c) => !c.deleted_at && c.period_start === prev.start)) continue
    const { data, error } = await supabase.rpc('close_period', { budget_id: id, period_start: prev.start })
    if (!error && Number(data) > 0) closed = true
  }
  return closed
}

/** Asks the server to record subscription charges that are due and not here yet. */
async function recordCharges(): Promise<boolean> {
  if (!supabase) return false
  const day = today()
  const budgets = new Map(((await db.budgets.toArray()) as unknown as Budget[]).map((b) => [b.id, b]))
  const subs = ((await db.subscriptions.toArray()) as unknown as Subscription[]).filter((s) => !s.deleted_at && !s.varies && s.starts_on <= day)
  if (!subs.length) return false
  const recorded = new Set(((await db.transactions.toArray()) as unknown as Transaction[]).flatMap((t) => (t.subscription_id ? [`${t.subscription_id}:${t.charge_on}`] : [])))
  const due = subs.some((s) => {
    const b = budgets.get(s.budget_id)
    return b && !b.archived_at && chargesBetween(s, b.first_period_start, day).some((d) => !recorded.has(`${s.id}:${d}`))
  })
  if (!due) return false
  const { data, error } = await supabase.rpc('record_charges', { today: day })
  return !error && Number(data) > 0
}

// ---------------------------------------------------------------------------------------------
// Push: the outbox goes to push_changes in seq order; rejections are resolved per row
// ---------------------------------------------------------------------------------------------

const PUSH_BATCH = 200
const BUDGET_CAP = 10

type Rejection = { table: string; id: string | null; reason: string; server_row: Record<string, unknown> | null }
export type PushResult = { applied: number; rejected: Rejection[] }
type BudgetState = { state: 'archived' | 'removed' | 'gone' | 'active'; name: string | null }

const payloadOf = (e: OutboxEntry) => (e.table === 'transfer_pair' ? { table: e.table, rows: e.rows } : { table: e.table, row: e.row })
const rowTable = (t: string) => (t === 'transfer_pair' ? 'transactions' : t)
const rowsOf = (e: { row?: Row; rows?: Row[] }) => e.rows ?? (e.row ? [e.row] : [])

/** Pairs each rejection with the outbox entry it belongs to (a transfer half points at its pair). */
function matchRejections(batch: OutboxEntry[], rejected: Rejection[]): Map<number, Rejection> {
  const out = new Map<number, Rejection>()
  for (const r of rejected) {
    const free = batch.filter((e) => !out.has(e.seq as number))
    const e = free.find((x) => x.table === r.table && (r.id === null || x.id === r.id))
      ?? free.find((x) => x.table === 'transfer_pair' && rowsOf(x).some((row) => String(row.id) === r.id))
    if (e) out.set(e.seq as number, r)
  }
  return out
}

/** Re-reads the budget and the user's own member row to tell "archived" from "removed". */
async function budgetState(budgetId: string, me: string): Promise<BudgetState> {
  const sb = supabase as NonNullable<typeof supabase>
  const local = (await db.budgets.get(budgetId)) as unknown as Budget | undefined
  const [b, m] = await Promise.all([
    sb.from('budgets').select('id, name, archived_at').eq('id', budgetId).maybeSingle(),
    sb.from('budget_members').select('removed_at').eq('budget_id', budgetId).eq('user_id', me).maybeSingle(),
  ])
  if (b.error) throw b.error
  if (m.error) throw m.error
  const name = (b.data?.name as string | undefined) ?? local?.name ?? null
  if (m.data?.removed_at) return { state: 'removed', name }
  if (b.data?.archived_at) return { state: 'archived', name }
  if (!b.data) return { state: m.data ? 'removed' : 'gone', name }
  return { state: 'active', name }
}

/** After a refused write, show the server's version of each row again (or drop a refused insert). */
async function revertRows(e: OutboxEntry) {
  const sb = supabase
  if (!sb) return
  const t = rowTable(e.table)
  const k = t === 'profiles' ? 'user_id' : 'id'
  for (const row of rowsOf(e)) {
    const id = keyOf(t, row)
    const { data, error } = await sb.from(t).select('*').eq(k, id).maybeSingle()
    if (error) continue
    await db.transaction('rw', db.table(t), db.outbox, async () => {
      // A newer local edit of the row is already queued: leave it alone
      const pending = (await db.outbox.toArray()).some((x) => rowTable(x.table) === t && rowsOf(x).some((r) => keyOf(t, r) === id))
      if (pending) return
      if (data) await db.table(t).put(data)
      else await db.table(t).delete(id)
    })
  }
}

/** Deletes applied entries and resolves rejected ones (TSD "Conflict cases"). */
export async function applyPushResult(batch: OutboxEntry[], res: PushResult, me: string): Promise<void> {
  const rejected = matchRejections(batch, res.rejected ?? [])
  await db.outbox.bulkDelete(batch.filter((e) => !rejected.has(e.seq as number)).map((e) => e.seq as number))
  const held = new Set((await db.conflicts.toArray()).filter((c) => c.reason === 'budget_cap' && c.table === 'budgets').map((c) => String(c.row.id)))
  const states = new Map<string, BudgetState>()
  for (const e of batch) {
    const r = rejected.get(e.seq as number)
    if (!r) continue
    const t = rowTable(r.table)
    if (r.reason === 'stale') {
      // Someone else's newer write wins: take it, unless the person has edited again since
      await db.transaction('rw', db.outbox, db.table(t), async () => {
        if (!(await db.outbox.get(e.seq as number))) return
        await db.outbox.delete(e.seq as number)
        if (r.server_row) await db.table(t).put(r.server_row)
      })
      continue
    }
    const budgetId = entryBudgetId(e)
    const localName = budgetId ? ((await db.budgets.get(budgetId)) as unknown as Budget | undefined)?.name ?? null : null
    if (/budget_cap/.test(r.reason) || (budgetId && held.has(budgetId))) {
      // The budget stays on this device, marked "not saved: at limit", with every row that waits for it
      if (e.table === 'budgets' && budgetId) held.add(budgetId)
      await moveToConflicts(e, { reason: 'budget_cap', budget_id: budgetId, budget_name: localName, detail: r.reason })
      continue
    }
    let reason: Conflict['reason'] = 'rejected'
    let name = localName
    let detail = friendlyError(r.reason)
    if (budgetId) {
      const s = states.get(budgetId) ?? await budgetState(budgetId, me)
      states.set(budgetId, s)
      name = s.name
      if (s.state === 'archived' || s.state === 'removed') reason = s.state
      if (s.state === 'gone') detail = 'This budget no longer exists.'
    }
    const moved = await moveToConflicts(e, { reason, budget_id: budgetId, budget_name: name, detail })
    // A removed member's rows of that budget are wiped by the next pull anyway
    if (moved && reason !== 'removed') await revertRows(e)
  }
}

async function pushOutbox(me: string) {
  const sb = supabase as NonNullable<typeof supabase>
  for (let round = 0; round < 100; round++) {
    const batch = await db.outbox.orderBy('seq').limit(PUSH_BATCH).toArray()
    if (!batch.length) return
    const { data, error } = await sb.rpc('push_changes', { rows: batch.map(payloadOf) })
    if (error) throw error
    await applyPushResult(batch, data as PushResult, me)
    if (batch.length < PUSH_BATCH) return
  }
}

let lastHeldTry = ''
/** A budget refused at the cap saves on its own once the person is under the cap again. */
async function retryHeldBudgets(me: string) {
  const held = (await db.conflicts.toArray()).filter((c) => c.reason === 'budget_cap')
  if (!held.length) return
  const heldIds = new Set(held.filter((c) => c.table === 'budgets').map((c) => String(c.row.id)))
  const budgets = (await db.budgets.toArray()) as unknown as Budget[]
  const active = budgets.filter((b) => b.owner_id === me && !b.archived_at && !heldIds.has(b.id)).length
  const room = BUDGET_CAP - active
  const key = `${active}:${[...heldIds].sort().join(',')}`
  if (room <= 0 || key === lastHeldTry) return
  lastHeldTry = key
  const ids = new Set([...heldIds].slice(0, room))
  await requeue(held.filter((c) => ids.has(c.budget_id ?? '')))
}

/** Puts held conflicts back in the outbox now (the "Try again" button). */
export async function retryConflicts(conflicts: Conflict[]): Promise<void> {
  lastHeldTry = ''
  await requeue(conflicts)
}

async function runSync() {
  const me = currentUserId()
  if (!supabase || !me) return
  if (!navigator.onLine) throw new Error('offline: network unavailable')
  await retryHeldBudgets(me)
  await pushOutbox(me)
  const before = await activeBudgetIds(me)
  await pullTable('budget_members')
  const after = await activeBudgetIds(me)
  for (const id of before) if (!after.has(id)) await purgeBudget(id, me)
  // A new membership exposes rows older than the watermarks: pull everything again
  const joined = [...after].some((id) => !before.has(id)) && (await db.meta.get('since:budgets')) !== undefined
  if (joined) await db.meta.where('key').startsWith('since:').delete()
  await Promise.all(SYNC_TABLES.filter((t) => t !== 'budget_members').map(pullTable))
  if (joined) await pullTable('budget_members')
  if (await recordCharges()) await pullTable('transactions')
  if (await closeEndedPeriods(me)) await pullTable('carries')
}

// ---------------------------------------------------------------------------------------------
// Loop: one run at a time, debounced triggers, backoff on network errors
// ---------------------------------------------------------------------------------------------

let running: Promise<void> | null = null
let again = false
let failures = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined
let debounceTimer: ReturnType<typeof setTimeout> | undefined

/** 2 s, 4 s, 8 s … capped at 5 minutes. */
export const backoffDelay = (failures: number) => Math.min(2000 * 2 ** failures, 300_000)

export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  return /Failed to fetch|NetworkError|network|Load failed|fetch failed|ERR_INTERNET|offline/i.test(msg)
}

/** One run at a time; a call during a run schedules one more. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  useSession.setState({ syncing: true })
  running = (async () => {
    try {
      do { again = false; await runSync() } while (again)
      failures = 0
      clearTimeout(retryTimer)
      useSession.setState({ lastSyncedAt: Date.now(), syncError: null })
    } catch (e) {
      useSession.setState({ syncError: friendlyError(e) })
      if (isNetworkError(e)) {
        clearTimeout(retryTimer)
        retryTimer = setTimeout(() => { void syncNow() }, backoffDelay(failures))
        failures++
      }
    } finally {
      useSession.setState({ syncing: false })
      running = null
    }
  })()
  return running
}

/** Debounced trigger for local writes and Realtime messages. */
export function requestSync(ms = 1000) {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => { void syncNow() }, ms)
}
onLocalWrite(() => requestSync(1000))

/** Tables whose changes reach other devices through Realtime. Messages only trigger a pull. */
const REALTIME_TABLES = ['transactions', 'budgets', 'budget_members', 'budget_amounts', 'carries', 'categories',
  'budget_paydays', 'budget_invites', 'incomes', 'notices', 'profiles', 'subscriptions'] as const

/** Starts the sync loop for the signed-in user; returns a stop function (sign-out). */
export function startSync(): () => void {
  const kick = () => { failures = 0; void syncNow() }
  const onVisible = () => { if (document.visibilityState === 'visible') kick() }
  kick()
  window.addEventListener('online', kick)
  window.addEventListener('focus', kick)
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(() => { void syncNow() }, 60_000)
  const channel = supabase ? supabase.channel(`pocked-sync-${currentUserId() ?? 'anon'}`) : null
  if (channel && supabase) {
    for (const table of REALTIME_TABLES) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => requestSync(300))
    }
    channel.subscribe()
  }
  return () => {
    window.removeEventListener('online', kick)
    window.removeEventListener('focus', kick)
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
    clearTimeout(retryTimer)
    clearTimeout(debounceTimer)
    if (channel && supabase) void supabase.removeChannel(channel)
  }
}

// ---------------------------------------------------------------------------------------------
// Write API kept from M1: push() now writes locally through the outbox and resolves at once
// ---------------------------------------------------------------------------------------------

export type PushEntry = { table: SyncTable; row: Record<string, unknown> }
export { write, writeTransfer } from './outbox'

/** Refuses what this device can already tell the server would refuse. */
async function checkLocally(entries: PushEntry[]) {
  const me = currentUserId()
  for (const e of entries) {
    if (e.table === 'budgets') {
      const r = e.row as Partial<Budget>
      if (r.owner_id !== me || r.archived_at || (await db.budgets.get(String(r.id)))) continue
      const owned = ((await db.budgets.toArray()) as unknown as Budget[]).filter((b) => b.owner_id === me && !b.archived_at)
      if (owned.length >= BUDGET_CAP) throw new Error(friendlyError('budget_cap'))
      continue
    }
    const budgetId = typeof e.row.budget_id === 'string' ? e.row.budget_id : null
    if (!budgetId) continue
    const b = (await db.budgets.get(budgetId)) as unknown as Budget | undefined
    // A subscription may still be ended after its budget was archived
    if (b?.archived_at && !(e.table === 'subscriptions' && e.row.deleted_at)) throw new Error(friendlyError('archived'))
  }
}

/** Saves rows on this device and queues them for the server (works offline). `localExtras` are
 *  only mirrored locally, for rows the server creates by itself. */
export async function push(entries: PushEntry[], localExtras: PushEntry[] = []): Promise<void> {
  await checkLocally(entries)
  await writeMany(entries, localExtras)
}

function requireOnline() {
  if (!supabase) throw new Error('Sync is not configured.')
  if (!navigator.onLine) throw new Error('You are offline. This change needs a connection.')
  return supabase
}

/** Calls a server function (membership, invites, archive), then syncs. Online only. */
export async function callRpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const sb = requireOnline()
  // Rows the call may depend on (a budget created a moment ago) reach the server first
  if (await db.outbox.count()) await syncNow()
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(friendlyError(error))
  await syncNow()
  return data as T
}

/** Client stamp for last write wins. */
export const stamp = () => Date.now()
export const newId = () => crypto.randomUUID()
