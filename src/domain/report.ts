// Dashboard and export aggregation (FR-5.3, FR-5.4, FR-3.6, TSD "Dashboard periods across budgets").
// Pure: takes plain rows and returns plain objects. The dashboard charts, their "Show as table"
// views, the CSV and the PDF all read the same DashboardReport, so the numbers always agree.
import { addDays, type Ymd } from './period'
import { periodAtOffset, summariseOffset, type BudgetInput, type PeriodSummary } from './summary'

export type ReportCategory = { id: string; name: string; type: 'budget' | 'expense' | 'topup'; archived_at: string | null }
export type ReportTx = {
  id: string; budget_id: string; type: 'expense' | 'topup' | 'transfer_out' | 'transfer_in'; category_id: string | null
  amount: number; date: Ymd; note: string | null; created_by: string; created_at?: string; deleted_at?: string | null
}
export type ReportBudget = {
  id: string
  name: string
  /** ISO timestamp or null. */
  archivedAt: string | null
  shared: boolean
  /** The budget category (Needs, Wants …). */
  categoryId: string | null
  input: BudgetInput
}
export type ReportSource = {
  budgets: ReportBudget[]
  transactions: ReportTx[]
  categories: ReportCategory[]
  /** Display name of a member, for "spend by member" and "logged by". */
  memberName: (userId: string) => string
}

/** 'all', 'private', 'shared', or one budget's id. */
export type BudgetFilter = string

export type Totals = {
  amount: number; carriedIn: number; topups: number; spent: number
  transfersIn: number; transfersOut: number; available: number; remainder: number
}
export type BudgetRow = {
  id: string; name: string; label: string; archived: boolean; shared: boolean
  categoryId: string | null; summary: PeriodSummary
}
export type CategoryRow = { id: string | null; label: string; removed: boolean; amount: number; share: number }
export type DayRow = { date: Ymd; amount: number }
export type MemberRow = { userId: string; name: string; amount: number; share: number }
export type MemberGroup = { budgetId: string; label: string; rows: MemberRow[] }
export type BudgetCategoryRow = { id: string | null; label: string; removed: boolean; budgets: number } & Totals

export type DashboardReport = {
  offset: number
  filter: BudgetFilter
  /** Earliest start to latest end of the budgets' periods at this offset. */
  span: { start: Ymd; end: Ymd } | null
  periodsDiffer: boolean
  budgets: BudgetRow[]
  totals: Totals
  byExpenseCategory: CategoryRow[]
  /** The same breakdown for each budget in the report, by budget id. */
  expenseCategoryByBudget: Record<string, CategoryRow[]>
  byTopupCategory: CategoryRow[]
  daily: DayRow[]
  byMember: MemberGroup[]
  byBudgetCategory: BudgetCategoryRow[]
  /** Transactions counted, oldest first: the CSV's rows. */
  transactions: ReportTx[]
}

export const emptyTotals = (): Totals => ({ amount: 0, carriedIn: 0, topups: 0, spent: 0, transfersIn: 0, transfersOut: 0, available: 0, remainder: 0 })

function addTo(t: Totals, s: Totals | PeriodSummary) {
  t.amount += s.amount; t.carriedIn += s.carriedIn; t.topups += s.topups; t.spent += s.spent
  t.transfersIn += s.transfersIn; t.transfersOut += s.transfersOut; t.available += s.available; t.remainder += s.remainder
}

export const archivedLabel = (name: string, archived: boolean) => archived ? `${name} (archived)` : name

/** Budgets a filter covers at an offset. An archived budget counts in the group filters only for
 *  periods that started before it was archived; picked on its own it always shows. */
export function budgetsInFilter(budgets: ReportBudget[], filter: BudgetFilter, today: Ymd, offset: number): ReportBudget[] {
  if (filter !== 'all' && filter !== 'private' && filter !== 'shared') return budgets.filter((b) => b.id === filter)
  return budgets.filter((b) => {
    if (filter === 'private' && b.shared) return false
    if (filter === 'shared' && !b.shared) return false
    if (!b.archivedAt) return true
    return periodAtOffset(today, b.input.rules, offset).start <= b.archivedAt.slice(0, 10)
  })
}

function byCategory(txs: ReportTx[], type: 'expense' | 'topup', cats: Map<string, ReportCategory>): CategoryRow[] {
  const sums = new Map<string | null, number>()
  for (const t of txs) if (t.type === type) sums.set(t.category_id, (sums.get(t.category_id) ?? 0) + t.amount)
  const total = [...sums.values()].reduce((n, v) => n + v, 0)
  return [...sums].map(([id, amount]) => {
    const c = id ? cats.get(id) : undefined
    const removed = Boolean(c?.archived_at)
    const label = c ? `${c.name}${removed ? ' (removed)' : ''}` : 'Uncategorised'
    return { id, label, removed, amount, share: total ? amount / total : 0 }
  }).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
}

export function categoryLabel(cats: Map<string, ReportCategory>, id: string | null): string {
  const c = id ? cats.get(id) : undefined
  return c ? `${c.name}${c.archived_at ? ' (removed)' : ''}` : ''
}

/** Everything the dashboard shows for one offset and filter. */
export function dashboardReport(src: ReportSource, filter: BudgetFilter, today: Ymd, offset: number): DashboardReport {
  const cats = new Map(src.categories.map((c) => [c.id, c]))
  const chosen = budgetsInFilter(src.budgets, filter, today, offset)
  const rows: BudgetRow[] = chosen.map((b) => ({
    id: b.id, name: b.name, label: archivedLabel(b.name, Boolean(b.archivedAt)), archived: Boolean(b.archivedAt),
    shared: b.shared, categoryId: b.categoryId, summary: summariseOffset(b.input, today, offset),
  }))
  const totals = emptyTotals()
  rows.forEach((r) => addTo(totals, r.summary))

  const periodOf = new Map(rows.map((r) => [r.id, r.summary.period]))
  const txs = src.transactions.filter((t) => {
    const p = periodOf.get(t.budget_id)
    return p && !t.deleted_at && t.date >= p.start && t.date <= p.end
  }).sort((a, b) => a.date.localeCompare(b.date) || (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id))

  const starts = rows.map((r) => r.summary.period.start).sort()
  const ends = rows.map((r) => r.summary.period.end).sort()
  const span = rows.length ? { start: starts[0], end: ends[ends.length - 1] } : null
  const periodsDiffer = new Set(starts).size > 1 || new Set(ends).size > 1

  const daily: DayRow[] = []
  if (span) {
    const perDay = new Map<Ymd, number>()
    for (const t of txs) if (t.type === 'expense') perDay.set(t.date, (perDay.get(t.date) ?? 0) + t.amount)
    for (let d = span.start; d <= span.end; d = addDays(d, 1)) daily.push({ date: d, amount: perDay.get(d) ?? 0 })
  }

  const byMember: MemberGroup[] = rows.filter((r) => r.shared).map((r) => {
    const sums = new Map<string, number>()
    for (const t of txs) if (t.budget_id === r.id && t.type === 'expense') sums.set(t.created_by, (sums.get(t.created_by) ?? 0) + t.amount)
    const total = [...sums.values()].reduce((n, v) => n + v, 0)
    return {
      budgetId: r.id, label: r.label,
      rows: [...sums].map(([userId, amount]) => ({ userId, name: src.memberName(userId), amount, share: total ? amount / total : 0 }))
        .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
    }
  })

  const groups = new Map<string | null, BudgetCategoryRow>()
  for (const r of rows) {
    const c = r.categoryId ? cats.get(r.categoryId) : undefined
    const g = groups.get(r.categoryId) ?? {
      id: r.categoryId, label: c ? `${c.name}${c.archived_at ? ' (removed)' : ''}` : 'No category',
      removed: Boolean(c?.archived_at), budgets: 0, ...emptyTotals(),
    }
    g.budgets += 1
    addTo(g, r.summary)
    groups.set(r.categoryId, g)
  }

  return {
    offset, filter, span, periodsDiffer, budgets: rows, totals,
    byExpenseCategory: byCategory(txs, 'expense', cats),
    expenseCategoryByBudget: Object.fromEntries(rows.map((r) => [r.id, byCategory(txs.filter((t) => t.budget_id === r.id), 'expense', cats)])),
    byTopupCategory: byCategory(txs, 'topup', cats),
    daily, byMember,
    byBudgetCategory: [...groups.values()].sort((a, b) => b.spent - a.spent || a.label.localeCompare(b.label)),
    transactions: txs,
  }
}

export type TrendPoint = { offset: number; span: { start: Ymd; end: Ymd } | null; totals: Totals }

/** Totals of the `count` periods ending at `offset`, oldest first (FR-5.4). */
export function trend(src: ReportSource, filter: BudgetFilter, today: Ymd, offset: number, count = 6): TrendPoint[] {
  const out: TrendPoint[] = []
  for (let o = offset - count + 1; o <= offset; o++) {
    const r = dashboardReport({ ...src, transactions: [] }, filter, today, o)
    out.push({ offset: o, span: r.span, totals: r.totals })
  }
  return out
}

/** Change against the previous value as a whole percentage; null when there is nothing to compare. */
export function changePct(now: number, before: number): number | null {
  if (before === 0) return null
  return Math.round(((now - before) / Math.abs(before)) * 100)
}

/** "63%", or one decimal under 10% ("4.1%"): the same in the dashboard tables and the PDF. */
export const formatShare = (share: number) => `${(share * 100).toFixed(share < 0.1 && share > 0 ? 1 : 0)}%`
