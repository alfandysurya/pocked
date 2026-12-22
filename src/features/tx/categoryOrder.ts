import type { Category, Transaction } from '../../data/types'
import type { Ymd } from '../../domain/period'

/** Categories used most since `since` first; ties and unused ones keep the order of the person's list. */
export function byUse(cats: Category[], transactions: Transaction[], since: Ymd): Category[] {
  const uses = new Map<string, number>()
  for (const t of transactions) {
    if (t.category_id && t.date >= since) uses.set(t.category_id, (uses.get(t.category_id) ?? 0) + 1)
  }
  return [...cats].sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0))
}
