// Income per plan period: one row per user and period_start, private to the user.
import { newId, push, stamp } from '../../data/sync'
import { currentUserId } from '../../data/session'
import type { Income } from '../../data/types'
import type { Ymd } from '../../domain/period'

export async function saveIncome(periodStart: Ymd, amount: number, existing: Income | null): Promise<void> {
  const me = currentUserId()
  if (!me) throw new Error('Sign in first.')
  const row: Income = existing
    ? { ...existing, amount, deleted_at: null, updated_at: Math.max(stamp(), existing.updated_at + 1) }
    : { id: newId(), user_id: me, period_start: periodStart, amount, deleted_at: null, updated_at: stamp() }
  await push([{ table: 'incomes', row }])
}
