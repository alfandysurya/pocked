// Resolving rejected writes from the conflicts screen (TSD "Conflict cases", FR-2.17).
import { db, type Conflict } from '../../data/db'
import { currentUserId } from '../../data/session'
import { newId, push, retryConflicts, stamp } from '../../data/sync'
import { entryBudgetId } from '../../data/outbox'
import type { Transaction } from '../../data/types'

/** Saves a refused expense or top-up in another budget as a new record, and drops the conflict.
 *  Used for "pick another budget" (archived) and "copy to one of your budgets" (removed). */
export async function placeElsewhere(c: Conflict, budgetId: string, categoryId: string): Promise<void> {
  const me = currentUserId()
  if (!me) throw new Error('Sign in first.')
  const old = c.row as unknown as Transaction
  const row: Transaction = {
    id: newId(), budget_id: budgetId, type: old.type, category_id: categoryId, amount: old.amount, date: old.date,
    note: old.note, transfer_id: null, created_by: me, deleted_at: null, updated_at: stamp(),
  }
  await push([{ table: 'transactions', row }])
  if (c.id !== undefined) await db.conflicts.delete(c.id)
}

/** Drops a refused change. The device already shows the server's version of the row. */
export async function discardConflict(c: Conflict): Promise<void> {
  if (c.id !== undefined) await db.conflicts.delete(c.id)
}

/** Sends refused changes again (for example after archiving a budget to get under the cap). */
export const retry = (cs: Conflict[]) => retryConflicts(cs)

const BUDGET_TABLES = ['budget_paydays', 'budget_invites', 'budget_amounts', 'subscriptions', 'transactions', 'carries']

/** Drops a budget that never reached the server (at the cap) with everything recorded in it. */
export async function discardHeldBudget(budgetId: string): Promise<void> {
  await db.transaction('rw', ['budgets', 'budget_members', 'outbox', 'conflicts', ...BUDGET_TABLES], async () => {
    await db.budgets.delete(budgetId)
    for (const t of BUDGET_TABLES) await db.table(t).where('budget_id').equals(budgetId).delete()
    await db.budget_members.where('budget_id').equals(budgetId).delete()
    const queued = (await db.outbox.toArray()).filter((e) => entryBudgetId(e) === budgetId)
    await db.outbox.bulkDelete(queued.map((e) => e.seq as number))
    const held = (await db.conflicts.toArray()).filter((c) => c.budget_id === budgetId)
    await db.conflicts.bulkDelete(held.map((c) => c.id as number))
  })
}
