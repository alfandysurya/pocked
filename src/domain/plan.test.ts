import { describe, expect, it } from 'vitest'
import { allocate, budgetAmountInPlan, percentages, periodStartsIn, planLines, planPeriod, type PlanBudget, type PlanLine } from './plan'

const rule = (paydayDay: number, toFriday = true) => [{ effectiveFrom: '2000-01-01', paydayDay, toFriday }]

describe('planPeriod', () => {
  it('follows the profile payday, 25 by default', () => {
    expect(planPeriod('2026-12-14', null)).toEqual({ start: '2026-11-25', end: '2026-12-24' })
    expect(planPeriod('2026-12-25', 25)).toEqual({ start: '2026-12-25', end: '2027-01-24' })
  })
  it('moves a weekend payday to the Friday before', () => {
    // 1 Aug 2026 is a Saturday, so the plan starts on Friday 31 July
    expect(planPeriod('2026-08-10', 1)).toEqual({ start: '2026-07-31', end: '2026-08-31' })
  })
})

describe('budget periods inside the plan period', () => {
  const plan = { start: '2026-11-25', end: '2026-12-24' }
  it('finds the period that starts inside it when paydays differ', () => {
    expect(periodStartsIn(plan, rule(1), '2026-01-01')).toEqual(['2026-12-01'])
    expect(periodStartsIn(plan, rule(25), '2026-01-01')).toEqual(['2026-11-25'])
  })
  it('skips periods before the budget began', () => {
    expect(periodStartsIn(plan, rule(1), '2027-01-01')).toEqual([])
  })
  it('can hold two starts, and sums both amounts', () => {
    const plan1 = planPeriod('2026-08-10', 1) // 31 Jul – 31 Aug
    const r = rule(31, false) // 31 Jul and 31 Aug
    expect(periodStartsIn(plan1, r, '2026-01-01')).toEqual(['2026-07-31', '2026-08-31'])
    expect(budgetAmountInPlan(plan1, r, '2026-01-01', [{ period_start: '2026-01-31', amount: 100, scope: 'onward' }])).toBe(200)
  })
  it('uses the amount of that period, including a this-period-only change', () => {
    const amounts = [
      { period_start: '2026-10-01', amount: 1_000_000, scope: 'onward' as const },
      { period_start: '2026-12-01', amount: 750_000, scope: 'only' as const },
    ]
    expect(budgetAmountInPlan(plan, rule(1), '2026-10-01', amounts)).toBe(750_000)
    expect(budgetAmountInPlan({ start: '2026-12-25', end: '2027-01-24' }, rule(1), '2026-10-01', amounts)).toBe(1_000_000)
  })
})

describe('planLines', () => {
  const plan = { start: '2026-11-25', end: '2026-12-24' }
  const base: PlanBudget = {
    id: 'a', name: 'Groceries', color: null, icon: null, owned: true, contribution: 300_000,
    rules: rule(25), firstPeriodStart: '2026-11-25', amounts: [{ period_start: '2026-11-25', amount: 2_000_000, scope: 'onward' }],
  }
  it('counts owned budgets at their amount and shared ones at the contribution', () => {
    const lines = planLines([base, { ...base, id: 'b', name: 'Rent', owned: false }], plan)
    expect(lines.map((l) => [l.id, l.basis, l.amount])).toEqual([['a', 'amount', 2_000_000], ['b', 'contribution', 300_000]])
  })
})

describe('allocate', () => {
  const line = (id: string, amount: number): PlanLine => ({ id, name: id, color: null, icon: null, basis: 'amount', amount })
  it('reports the unallocated gap', () => {
    const a = allocate(10_000_000, [line('a', 5_000_000), line('b', 2_500_000)])
    expect(a.allocated).toBe(7_500_000)
    expect(a.unallocated).toBe(2_500_000)
    expect(a.segments.map((s) => s.pct)).toEqual([50, 25])
    expect(a.gapPct).toBe(25)
  })
  it('reports over-allocation and scales the bar to what is allocated', () => {
    const a = allocate(4_000_000, [line('a', 3_000_000), line('b', 2_000_000)])
    expect(a.unallocated).toBe(-1_000_000)
    expect(a.gapPct).toBe(0)
    expect(a.segments.map((s) => s.pct)).toEqual([60, 40])
    expect(a.segments.map((s) => s.incomePct)).toEqual([75, 50])
  })
  it('is exactly 0 when every rupiah is allocated', () => {
    const a = allocate(3_000_000, [line('a', 1_000_000), line('b', 2_000_000), line('c', 0)])
    expect(a.unallocated).toBe(0)
    expect(a.segments).toHaveLength(2)
  })
  it('with no income, every line is over-allocated and has no share of income', () => {
    const a = allocate(0, [line('a', 100)])
    expect(a.unallocated).toBe(-100)
    expect(a.segments[0].incomePct).toBeNull()
  })
})

describe('percentages', () => {
  it('adds up to 100 when the parts fill the whole', () => {
    expect(percentages([1, 1, 1], 3)).toEqual([34, 33, 33])
    expect(percentages([1, 1, 1], 3).reduce((a, b) => a + b)).toBe(100)
  })
  it('is all zero for an empty whole', () => expect(percentages([0, 0], 0)).toEqual([0, 0]))
})
