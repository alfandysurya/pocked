import { newId, push, stamp } from '../../data/sync'
import { currentUserId } from '../../data/session'
import type { Transaction } from '../../data/types'
import type { Ymd } from '../../domain/period'

export type TxDraft = { type: 'expense' | 'topup'; budgetId: string; categoryId: string; amount: number; date: Ymd; note: string }

export async function addTransaction(d: TxDraft): Promise<Transaction> {
  const me = currentUserId()
  if (!me) throw new Error('Sign in first.')
  const row: Transaction = {
    id: newId(), budget_id: d.budgetId, type: d.type, category_id: d.categoryId, amount: d.amount, date: d.date,
    note: d.note.trim() || null, transfer_id: null, created_by: me, deleted_at: null, updated_at: stamp(),
  }
  await push([{ table: 'transactions', row }])
  return row
}

export async function updateTransaction(t: Transaction, d: TxDraft): Promise<void> {
  await push([{ table: 'transactions', row: {
    ...t, budget_id: d.budgetId, type: d.type, category_id: d.categoryId, amount: d.amount, date: d.date,
    note: d.note.trim() || null, updated_at: stamp(),
  } }])
}

/** Puts a record back as it was before an edit. */
export const restoreTransaction = (before: Transaction) => push([{ table: 'transactions', row: { ...before, updated_at: stamp() } }])

/** Deletes are soft, so Undo just clears deleted_at again. */
export const setTransactionDeleted = (t: Transaction, deleted: boolean) =>
  push([{ table: 'transactions', row: { ...t, deleted_at: deleted ? new Date().toISOString() : null, updated_at: stamp() } }])
