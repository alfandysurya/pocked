// Local-first writes (TSD "Writes"): every create, edit and delete lands in Dexie and in the
// outbox in one transaction, so screens work offline. The sync loop pushes the outbox later.
import { db, type Conflict, type OutboxEntry, type Row } from './db'

/** Tables the outbox may carry, plus the transfer pair pseudo-table push_changes understands. */
export type OutboxTable = string

/** Primary key of a synced row (profiles are keyed by user_id, everything else by id). */
export const keyOf = (table: string, row: Record<string, unknown>): string =>
  String(table === 'profiles' ? row.user_id : row.id)

/** The budget a row belongs to, if any (used for conflicts and membership loss). */
export function budgetIdOf(table: string, row: Record<string, unknown> | undefined): string | null {
  if (!row) return null
  if (table === 'budgets') return String(row.id)
  return typeof row.budget_id === 'string' ? row.budget_id : null
}

/** Budget of an outbox entry or conflict; a transfer belongs to its outgoing half's budget. */
export const entryBudgetId = (e: { table: string; row?: Row; rows?: Row[] }) =>
  budgetIdOf(e.table === 'transfer_pair' ? 'transactions' : e.table, e.row ?? e.rows?.[0])

let requester: () => void = () => {}
/** The sync engine registers how a local write asks for a push (debounced there). */
export function onLocalWrite(fn: () => void) { requester = fn }

export type WriteEntry = { table: string; row: Record<string, unknown> }

function stampFor(row: Record<string, unknown>, existing: Record<string, unknown> | undefined): number {
  return Math.max(Date.now(), Number(row.updated_at ?? 0), Number(existing?.updated_at ?? 0) + 1)
}

/** Puts rows and their coalesced outbox entries; must run inside a Dexie transaction. */
async function putEntries(entries: WriteEntry[]): Promise<Row[]> {
  const out: Row[] = []
  for (const { table, row } of entries) {
    const key = keyOf(table, row)
    const existing = (await db.table(table).get(key)) as Row | undefined
    const stamped = { ...row, updated_at: stampFor(row, existing) } as Row
    await db.table(table).put(stamped)
    // Repeated edits of one row travel as one entry
    await db.outbox.where('[table+id]').equals([table, key]).delete()
    await db.outbox.add({ table, id: key, row: stamped, attempts: 0 })
    out.push(stamped)
  }
  return out
}

async function putTransfer(outRow: Record<string, unknown>, inRow: Record<string, unknown>): Promise<[Row, Row]> {
  const rows: Row[] = []
  for (const r of [outRow, inRow]) {
    const existing = (await db.transactions.get(String(r.id))) as Row | undefined
    const stamped = { ...r, updated_at: stampFor(r, existing) } as Row
    await db.transactions.put(stamped)
    // A pair replaces any single-row entries of its halves
    await db.outbox.where('[table+id]').equals(['transactions', String(r.id)]).delete()
    rows.push(stamped)
  }
  await db.outbox.where('[table+id]').equals(['transfer_pair', String(outRow.id)]).delete()
  await db.outbox.add({ table: 'transfer_pair', id: String(outRow.id), rows, attempts: 0 })
  return [rows[0], rows[1]]
}

/** Writes rows locally and queues them, all in one transaction. `localOnly` rows are only mirrored
 *  in Dexie (for example a membership row the server will create itself). */
export async function writeMany(entries: WriteEntry[], localOnly: WriteEntry[] = []): Promise<Row[]> {
  const tables = new Set<string>(['outbox', ...entries.map((e) => e.table), ...localOnly.map((e) => e.table)])
  // Transfer halves written through push() travel as one pair
  const transfers = entries.filter((e) => e.table === 'transactions' && String(e.row.type).startsWith('transfer'))
  const singles = entries.filter((e) => !transfers.includes(e))
  const pairs: [WriteEntry, WriteEntry][] = []
  for (const o of transfers.filter((e) => e.row.type === 'transfer_out')) {
    const i = transfers.find((e) => e.row.type === 'transfer_in' && e.row.transfer_id === o.row.transfer_id)
    if (!i) throw new Error('A transfer needs both halves.')
    pairs.push([o, i])
  }
  if (pairs.length * 2 !== transfers.length) throw new Error('A transfer needs both halves.')
  const written = await db.transaction('rw', [...tables].map((t) => db.table(t)), async () => {
    const rows = await putEntries(singles)
    for (const [o, i] of pairs) rows.push(...(await putTransfer(o.row, i.row)))
    for (const e of localOnly) await db.table(e.table).put(e.row)
    return rows
  })
  requester()
  return written
}

/** Writes one row locally and queues it for the server. Deletes are writes of deleted_at. */
export async function write(table: string, row: Record<string, unknown>): Promise<Row> {
  return (await writeMany([{ table, row }]))[0]
}

/** Writes both halves of a transfer and one outbox entry, so they reach the server together. */
export async function writeTransfer(outRow: Record<string, unknown>, inRow: Record<string, unknown>): Promise<[Row, Row]> {
  const rows = await db.transaction('rw', db.transactions, db.outbox, () => putTransfer(outRow, inRow))
  requester()
  return rows
}

/** updated_at of each row that still waits in the outbox, keyed `${table}:${id}`. */
export async function pendingStamps(): Promise<Map<string, number>> {
  const m = new Map<string, number>()
  for (const e of await db.outbox.toArray()) {
    if (e.table === 'transfer_pair') for (const r of e.rows ?? []) m.set(`transactions:${keyOf('transactions', r)}`, r.updated_at)
    else if (e.row) m.set(`${e.table}:${e.id}`, e.row.updated_at)
  }
  return m
}

/** Puts pulled rows, except where a pending local write of the same row is newer. */
export async function putPulled(table: string, rows: Record<string, unknown>[]): Promise<number> {
  if (!rows.length) return 0
  return db.transaction('rw', db.table(table), db.outbox, async () => {
    const pending = await pendingStamps()
    const keep = rows.filter((r) => {
      const p = pending.get(`${table}:${keyOf(table, r)}`)
      return p === undefined || Number(r.updated_at) >= p
    })
    if (keep.length) await db.table(table).bulkPut(keep)
    return keep.length
  })
}

const conflictKey = (c: { table: string; row?: Row; rows?: Row[] }) =>
  `${c.table}:${keyOf(c.table === 'transfer_pair' ? 'transactions' : c.table, (c.row ?? c.rows?.[0] ?? {}) as Row)}`

/** Moves an outbox entry into conflicts (replacing an older conflict of the same row). Returns false
 *  when the entry was superseded by a newer write in the meantime. */
export async function moveToConflicts(e: OutboxEntry, c: Omit<Conflict, 'id' | 'table' | 'row' | 'rows'>): Promise<boolean> {
  return db.transaction('rw', db.outbox, db.conflicts, async () => {
    if (e.seq === undefined || !(await db.outbox.get(e.seq))) return false
    await db.outbox.delete(e.seq)
    const key = conflictKey(e)
    const same = (await db.conflicts.toArray()).filter((x) => conflictKey(x) === key).map((x) => x.id as number)
    await db.conflicts.bulkDelete(same)
    await db.conflicts.add({ ...c, table: e.table, row: e.row as Row, ...(e.rows ? { rows: e.rows } : {}), at: Date.now() })
    return true
  })
}

const ORDER = ['budgets', 'budget_paydays', 'budget_amounts']
const rank = (t: string) => (ORDER.includes(t) ? ORDER.indexOf(t) : ORDER.length)

/** Puts conflicts back in the outbox (budgets first, so their rows can follow) and drops them. */
export async function requeue(conflicts: Conflict[]): Promise<void> {
  const sorted = [...conflicts].sort((a, b) => rank(a.table) - rank(b.table) || (a.at ?? 0) - (b.at ?? 0))
  const tables = new Set<string>(['outbox', 'conflicts', 'transactions', ...sorted.map((c) => c.table).filter((t) => t !== 'transfer_pair')])
  await db.transaction('rw', [...tables].map((t) => db.table(t)), async () => {
    for (const c of sorted) {
      if (c.table === 'transfer_pair' && c.rows) await putTransfer(c.rows[0], c.rows[1])
      else if (c.row) await putEntries([{ table: c.table, row: c.row }])
      if (c.id !== undefined) await db.conflicts.delete(c.id)
    }
  })
  requester()
}
