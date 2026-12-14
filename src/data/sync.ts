// M1 sync: writes go straight to Supabase through push_changes (online only); reads come from
// Dexie, which pulls every table with pull_changes on start, focus, reconnect, every minute
// and after each write. M2 puts an outbox in front of push without changing the screens.
import { db } from './db'
import { supabase } from './supabase'
import { currentUserId, today, useSession } from './session'
import { friendlyError } from './errors'
import { periodFor, prevPeriod, type PaydayRule } from '../domain/period'
import type { Budget, BudgetMember, BudgetPayday, Carry } from './types'

export const SYNC_TABLES = ['budget_members', 'profiles', 'categories', 'budgets', 'budget_paydays',
  'budget_invites', 'budget_amounts', 'transactions', 'carries', 'incomes', 'notices'] as const
export type SyncTable = (typeof SYNC_TABLES)[number]
const BUDGET_TABLES = ['budget_paydays', 'budget_invites', 'budget_amounts', 'transactions', 'carries'] as const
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
    if (res.rows.length) await db.table(t).bulkPut(res.rows)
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

/** A removed member keeps no rows of that budget on the device (TSD: membership loss). */
async function purgeBudget(budgetId: string, me: string) {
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

async function runSync() {
  const me = currentUserId()
  if (!supabase || !me) return
  const before = await activeBudgetIds(me)
  await pullTable('budget_members')
  const after = await activeBudgetIds(me)
  for (const id of before) if (!after.has(id)) await purgeBudget(id, me)
  // A new membership exposes rows older than the watermarks: pull everything again
  const joined = [...after].some((id) => !before.has(id)) && (await db.meta.get('since:budgets')) !== undefined
  if (joined) await db.meta.where('key').startsWith('since:').delete()
  await Promise.all(SYNC_TABLES.filter((t) => t !== 'budget_members').map(pullTable))
  if (joined) await pullTable('budget_members')
  if (await closeEndedPeriods(me)) await pullTable('carries')
}

let running: Promise<void> | null = null
let again = false

/** One run at a time; a call during a run schedules one more. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  useSession.setState({ syncing: true })
  running = (async () => {
    try {
      do { again = false; await runSync() } while (again)
      useSession.setState({ lastSyncedAt: Date.now(), syncError: null })
    } catch (e) {
      useSession.setState({ syncError: friendlyError(e) })
    } finally {
      useSession.setState({ syncing: false })
      running = null
    }
  })()
  return running
}

/** Starts the pull loop for the signed-in user; returns a stop function. */
export function startSync(): () => void {
  const kick = () => { void syncNow() }
  const onVisible = () => { if (document.visibilityState === 'visible') kick() }
  kick()
  window.addEventListener('online', kick)
  window.addEventListener('focus', kick)
  document.addEventListener('visibilitychange', onVisible)
  const timer = setInterval(kick, 60_000)
  return () => {
    window.removeEventListener('online', kick)
    window.removeEventListener('focus', kick)
    document.removeEventListener('visibilitychange', onVisible)
    clearInterval(timer)
  }
}

export type PushEntry = { table: SyncTable; row: Record<string, unknown> }
type PushResult = { applied: number; rejected: { table: string; id: string | null; reason: string; server_row: Record<string, unknown> | null }[] }

function requireOnline() {
  if (!supabase) throw new Error('Sync is not configured.')
  if (!navigator.onLine) throw new Error('No connection. Pockéd needs the internet to save for now.')
  return supabase
}

/** Saves rows through push_changes, then mirrors them in Dexie. Throws a readable error on rejection. */
export async function push(entries: PushEntry[], localExtras: PushEntry[] = []): Promise<void> {
  const sb = requireOnline()
  const { data, error } = await sb.rpc('push_changes', { rows: entries })
  if (error) throw new Error(friendlyError(error))
  const res = data as PushResult
  const rejectedIds = new Set(res.rejected.map((r) => r.id))
  const ok = [...entries, ...localExtras].filter((e) => !rejectedIds.has(String(e.row.id ?? '')))
  for (const e of ok) await db.table(e.table).put(e.row)
  for (const r of res.rejected) if (r.server_row) await db.table(r.table).put(r.server_row)
  void syncNow()
  if (res.rejected.length) throw new Error(friendlyError(res.rejected[0].reason))
}

/** Calls a server function (membership, invites, archive), then pulls. */
export async function callRpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const sb = requireOnline()
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(friendlyError(error))
  await syncNow()
  return data as T
}

/** Client stamp for last write wins. */
export const stamp = () => Date.now()
export const newId = () => crypto.randomUUID()
