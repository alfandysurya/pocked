// Local store. In M1 screens read through Dexie after a pull; from M2 every write goes through
// the outbox (src/data/outbox.ts) and the sync engine. Rows keep Postgres's snake_case names.
import Dexie, { type EntityTable } from 'dexie'

export type Row = Record<string, unknown> & { updated_at: number }
export type OutboxEntry = { seq?: number; table: string; id: string; row?: Row; rows?: Row[]; attempts: number; lastError?: string }
export type Meta = { key: string; value: unknown }
/** A rejected write waiting for the person. reason: 'archived' | 'removed' | 'budget_cap' | 'rejected'. */
export type Conflict = {
  id?: number; table: string; row: Row; reason: string
  rows?: Row[]; budget_id?: string | null; budget_name?: string | null; detail?: string; at?: number
}

type Tables = {
  profiles: EntityTable<Row, 'user_id'>
  categories: EntityTable<Row, 'id'>
  budgets: EntityTable<Row, 'id'>
  budget_paydays: EntityTable<Row, 'id'>
  budget_members: EntityTable<Row>
  budget_invites: EntityTable<Row, 'id'>
  budget_amounts: EntityTable<Row, 'id'>
  transactions: EntityTable<Row, 'id'>
  subscriptions: EntityTable<Row, 'id'>
  carries: EntityTable<Row, 'id'>
  incomes: EntityTable<Row, 'id'>
  notices: EntityTable<Row, 'id'>
  outbox: EntityTable<OutboxEntry, 'seq'>
  meta: EntityTable<Meta, 'key'>
  conflicts: EntityTable<Conflict, 'id'>
}

function open() {
  const d = new Dexie('pocked') as Dexie & Tables
  d.version(1).stores({
    profiles: 'user_id',
    categories: 'id, owner_id, [owner_id+type]',
    budgets: 'id, owner_id, archived_at',
    budget_paydays: 'id, budget_id',
    budget_members: '[budget_id+user_id], user_id, budget_id',
    budget_invites: 'id, budget_id, email',
    budget_amounts: 'id, budget_id',
    transactions: 'id, budget_id, [budget_id+date], date, created_by',
    carries: 'id, budget_id, to_budget_id',
    incomes: 'id, period_start',
    notices: 'id, read_at',
    outbox: '++seq, [table+id]',
    meta: 'key',
    conflicts: '++id',
  })
  d.version(2).stores({ subscriptions: 'id, budget_id' })
  return d
}

export let db = open()

/** Deletes the whole local database and opens an empty one (sign-out, account switch). */
export async function resetLocalData(): Promise<void> {
  db.close()
  await Dexie.delete('pocked')
  db = open()
}
