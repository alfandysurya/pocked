import { describe, expect, it } from 'vitest'
import { budgetsInFilter, changePct, dashboardReport, formatShare, trend, type ReportBudget, type ReportSource, type ReportTx } from './report'
import type { BudgetInput } from './summary'

const r25 = [{ effectiveFrom: '2026-01-01', paydayDay: 25, toFriday: true }]
const r20 = [{ effectiveFrom: '2026-01-01', paydayDay: 20, toFriday: false }]

let n = 0
const tx = (budget_id: string, type: ReportTx['type'], amount: number, date: string, extra: Partial<ReportTx> = {}): ReportTx =>
  ({ id: `t${++n}`, budget_id, type, amount, date, category_id: null, note: null, created_by: 'ana', created_at: `${date}T10:00:00Z`, ...extra })

function budget(id: string, over: Partial<ReportBudget> = {}, input: Partial<BudgetInput> = {}): ReportBudget {
  return {
    id, name: id, archivedAt: null, shared: false, categoryId: 'needs', ...over,
    input: { id, firstPeriodStart: '2026-09-25', endRule: 'move', rules: r25, amounts: [{ period_start: '2026-09-25', amount: 1_000_000, scope: 'onward' }], transactions: [], carries: [], ...input },
  }
}

function source(budgets: ReportBudget[], txs: ReportTx[]): ReportSource {
  // each budget's input carries its own transactions, as useLedger builds them
  const withTx = budgets.map((b) => ({ ...b, input: { ...b.input, transactions: txs.filter((t) => t.budget_id === b.id) } }))
  return {
    budgets: withTx, transactions: txs,
    categories: [
      { id: 'food', name: 'Food', type: 'expense', archived_at: null },
      { id: 'taxi', name: 'Transport', type: 'expense', archived_at: '2026-12-01T00:00:00Z' },
      { id: 'pay', name: 'Salary', type: 'topup', archived_at: null },
      { id: 'needs', name: 'Needs', type: 'budget', archived_at: null },
      { id: 'wants', name: 'Wants', type: 'budget', archived_at: null },
    ],
    memberName: (u) => ({ ana: 'Ana', budi: 'Budi' })[u] ?? 'Former member',
  }
}

const TODAY = '2026-12-14' // period 25 Nov – 24 Dec for payday 25

describe('dashboardReport', () => {
  const txs = [
    tx('groceries', 'expense', 200_000, '2026-12-01', { category_id: 'food' }),
    tx('groceries', 'expense', 50_000, '2026-12-01', { category_id: 'taxi', created_by: 'budi' }),
    tx('groceries', 'expense', 30_000, '2026-12-02', { category_id: 'food', deleted_at: '2026-12-03' }),
    tx('groceries', 'topup', 100_000, '2026-12-05', { category_id: 'pay' }),
    tx('groceries', 'expense', 999, '2026-11-24', { category_id: 'food' }), // previous period
    tx('fun', 'expense', 1_200_000, '2026-12-10', { category_id: 'food' }),
  ]
  const src = source([budget('groceries', { shared: true }), budget('fun', { categoryId: 'wants' })], txs)
  const r = dashboardReport(src, 'all', TODAY, 0)

  it('sums per budget and in total', () => {
    expect(r.span).toEqual({ start: '2026-11-25', end: '2026-12-24' })
    expect(r.periodsDiffer).toBe(false)
    expect(r.budgets.map((b) => [b.id, b.summary.spent, b.summary.remainder])).toEqual([['groceries', 250_000, 850_000], ['fun', 1_200_000, -200_000]])
    expect(r.totals).toMatchObject({ amount: 2_000_000, topups: 100_000, spent: 1_450_000, remainder: 650_000 })
  })

  it('groups spend by expense category, marking removed ones', () => {
    expect(r.byExpenseCategory.map((c) => [c.label, c.amount])).toEqual([['Food', 1_400_000], ['Transport (removed)', 50_000]])
    expect(r.byExpenseCategory[0].share).toBeCloseTo(1_400_000 / 1_450_000)
    expect(r.byTopupCategory.map((c) => [c.label, c.amount])).toEqual([['Salary', 100_000]])
  })

  it('breaks spend down by expense category within each budget', () => {
    expect(r.expenseCategoryByBudget.groceries.map((c) => [c.label, c.amount, Math.round(c.share * 100)])).toEqual([['Food', 200_000, 80], ['Transport (removed)', 50_000, 20]])
    expect(r.expenseCategoryByBudget.fun.map((c) => [c.label, c.amount, c.share])).toEqual([['Food', 1_200_000, 1]])
  })

  it('lists every day of the span with its spending', () => {
    expect(r.daily).toHaveLength(30)
    expect(r.daily.find((d) => d.date === '2026-12-01')?.amount).toBe(250_000)
    expect(r.daily.find((d) => d.date === '2026-12-02')?.amount).toBe(0)
  })

  it('splits shared budgets by member', () => {
    expect(r.byMember).toEqual([{ budgetId: 'groceries', label: 'groceries', rows: [
      { userId: 'ana', name: 'Ana', amount: 200_000, share: 0.8 },
      { userId: 'budi', name: 'Budi', amount: 50_000, share: 0.2 },
    ] }])
  })

  it('groups budgets by budget category (FR-3.6)', () => {
    expect(r.byBudgetCategory.map((g) => [g.label, g.budgets, g.spent, g.remainder])).toEqual([['Wants', 1, 1_200_000, -200_000], ['Needs', 1, 250_000, 850_000]])
  })

  it('keeps the counted transactions oldest first', () => {
    expect(r.transactions.map((t) => t.amount)).toEqual([200_000, 50_000, 100_000, 1_200_000])
  })

  it('steps to the previous period', () => {
    const prev = dashboardReport(src, 'all', TODAY, -1)
    expect(prev.span).toEqual({ start: '2026-10-23', end: '2026-11-24' })
    expect(prev.totals.spent).toBe(999)
  })
})

describe('budget periods across budgets', () => {
  it('uses each budget’s own period and the span between them', () => {
    const src = source([budget('a'), budget('b', {}, { rules: r20, firstPeriodStart: '2026-09-20' })], [
      tx('a', 'expense', 10, '2026-11-22'), // before a's period (25 Nov – 24 Dec)
      tx('b', 'expense', 20, '2026-11-22'), // inside b's period (20 Nov – 19 Dec)
    ])
    const r = dashboardReport(src, 'all', TODAY, 0)
    expect(r.span).toEqual({ start: '2026-11-20', end: '2026-12-24' })
    expect(r.periodsDiffer).toBe(true)
    expect(r.totals.spent).toBe(20)
    expect(r.daily[0]).toEqual({ date: '2026-11-20', amount: 0 })
  })
})

describe('budgetsInFilter', () => {
  const bs = [budget('p'), budget('s', { shared: true }), budget('old', { archivedAt: '2026-11-30T08:00:00Z' })]
  it('filters private and shared', () => {
    expect(budgetsInFilter(bs, 'private', TODAY, 0).map((b) => b.id)).toEqual(['p', 'old'])
    expect(budgetsInFilter(bs, 'shared', TODAY, 0).map((b) => b.id)).toEqual(['s'])
  })
  it('leaves archived budgets out of periods after they were archived', () => {
    expect(budgetsInFilter(bs, 'all', '2027-01-10', 0).map((b) => b.id)).toEqual(['p', 's'])
    expect(budgetsInFilter(bs, 'all', '2027-01-10', -1).map((b) => b.id)).toEqual(['p', 's', 'old'])
  })
  it('one budget, archived or not', () => {
    expect(budgetsInFilter(bs, 'old', '2027-01-10', 0).map((b) => b.id)).toEqual(['old'])
  })
  it('marks archived budgets in labels', () => {
    const r = dashboardReport(source(bs, []), 'old', TODAY, 0)
    expect(r.budgets[0].label).toBe('old (archived)')
  })
})

describe('trend', () => {
  it('gives six periods ending at the offset, oldest first', () => {
    const src = source([budget('a')], [tx('a', 'expense', 300_000, '2026-11-01'), tx('a', 'expense', 100_000, '2026-12-01')])
    const t = trend(src, 'all', TODAY, 0)
    expect(t.map((p) => p.offset)).toEqual([-5, -4, -3, -2, -1, 0])
    expect(t.map((p) => p.totals.spent)).toEqual([0, 0, 0, 0, 300_000, 100_000])
    expect(t[5].span).toEqual({ start: '2026-11-25', end: '2026-12-24' })
    expect(t[0].totals.amount).toBe(0) // before the budget existed
  })
})

describe('changePct', () => {
  it('compares with the previous value', () => {
    expect(changePct(150, 100)).toBe(50)
    expect(changePct(50, 100)).toBe(-50)
    expect(changePct(5, 0)).toBeNull()
  })
})

describe('formatShare', () => {
  it('rounds shares', () => {
    expect(formatShare(0.634)).toBe('63%')
    expect(formatShare(0.041)).toBe('4.1%')
    expect(formatShare(0)).toBe('0%')
  })
})
