// Turns the Dexie ledger into the plain ReportSource that src/domain/report.ts aggregates.
import { membersOf, type Ledger } from '../../data/hooks'
import type { Permissions } from '../../data/types'
import type { ReportBudget, ReportSource } from '../../domain/report'

/** A member's name as exports print it (the signed-in user too, not "You"). */
export function personName(l: Ledger, userId: string): string {
  const p = l.profiles.get(userId)
  return p?.display_name || p?.email?.split('@')[0] || 'Former member'
}

export function reportSource(l: Ledger): ReportSource {
  const budgets: ReportBudget[] = []
  for (const b of l.budgets) {
    const input = l.inputs.get(b.id)
    if (!input) continue
    budgets.push({ id: b.id, name: b.name, archivedAt: b.archived_at, shared: membersOf(l, b.id).length > 1, categoryId: b.category_id, input })
  }
  return { budgets, transactions: l.transactions, categories: l.categories, memberName: (u) => personName(l, u) }
}

/** Export is checked in the client only (TSD). Unlike can(), archived budgets keep it: their records still export. */
export function canExport(l: Ledger, budgetId: string): boolean {
  const m = l.myMembership.get(budgetId)
  if (!m) return false
  return m.role === 'owner' || Boolean((m.permissions as Permissions).export)
}

export function filterName(l: Ledger, filter: string): string {
  if (filter === 'all') return 'All budgets'
  if (filter === 'private') return 'All private budgets'
  if (filter === 'shared') return 'All shared budgets'
  const b = l.byId.get(filter)
  return b ? `${b.name}${b.archived_at ? ' (archived)' : ''}` : 'All budgets'
}
