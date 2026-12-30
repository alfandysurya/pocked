import { describe, expect, it } from 'vitest'
import { achievedPct, amountFor, summarise, summariseOffset, type BudgetInput, type CarryRow } from './summary'

const rules = [{ effectiveFrom: '2026-06-25', paydayDay: 25, toFriday: true }]
const budget = (over: Partial<BudgetInput> = {}): BudgetInput => ({
  id: 'b1', firstPeriodStart: '2026-11-25', endRule: 'carry', rules,
  amounts: [{ period_start: '2026-11-25', amount: 1_000_000, scope: 'onward' }],
  transactions: [], carries: [], ...over,
})

describe('amountFor', () => {
  const rows = [
    { period_start: '2026-10-23', amount: 1_000_000, scope: 'onward' as const },
    { period_start: '2026-11-25', amount: 2_000_000, scope: 'onward' as const },
    { period_start: '2026-12-24', amount: 500_000, scope: 'only' as const },
    { period_start: '2027-01-25', amount: 9, scope: 'onward' as const, deleted_at: '2026-12-01' },
  ]
  it('uses the latest onward row', () => expect(amountFor(rows, '2027-01-25', rules)).toBe(2_000_000))
  it('an only row wins for its period', () => expect(amountFor(rows, '2026-12-24', rules)).toBe(500_000))
  it('is 0 before the first row', () => expect(amountFor(rows, '2026-09-25', rules)).toBe(0))
})

describe('summarise', () => {
  it('sums the current period', () => {
    const s = summarise(budget({ transactions: [
      { type: 'expense', amount: 200_000, date: '2026-12-01' },
      { type: 'expense', amount: 50_000, date: '2026-12-02', deleted_at: '2026-12-03' },
      { type: 'topup', amount: 100_000, date: '2026-12-05' },
      { type: 'expense', amount: 999, date: '2026-11-24' },
    ] }), '2026-12-10')
    expect(s.period).toEqual({ start: '2026-11-25', end: '2026-12-24' })
    expect(s).toMatchObject({ amount: 1_000_000, carriedIn: 0, spent: 200_000, topups: 100_000, available: 1_100_000, remainder: 900_000, provisional: false })
  })

  it('uses the server carry for a closed period', () => {
    const carries: CarryRow[] = [{ budget_id: 'b1', period_start: '2026-11-25', kind: 'carry', to_budget_id: 'b1', amount: 300_000, lands_on: '2026-12-25' }]
    const s = summarise(budget({ carries }), '2026-12-30')
    expect(s).toMatchObject({ carriedIn: 300_000, remainder: 1_300_000, provisional: false })
  })

  it('estimates the carry of a period not closed yet', () => {
    const s = summarise(budget({ transactions: [{ type: 'expense', amount: 400_000, date: '2026-12-01' }] }), '2026-12-30')
    expect(s).toMatchObject({ carriedIn: 600_000, remainder: 1_600_000, provisional: true })
  })

  it('a move rule restarts at the amount, but overspend still carries', () => {
    const under = summarise(budget({ endRule: 'move', transactions: [{ type: 'expense', amount: 400_000, date: '2026-12-01' }] }), '2026-12-30')
    expect(under.carriedIn).toBe(0)
    const over = summarise(budget({ endRule: 'move', transactions: [{ type: 'expense', amount: 1_250_000, date: '2026-12-01' }] }), '2026-12-30')
    expect(over).toMatchObject({ carriedIn: -250_000, remainder: 750_000 })
  })

  it('adds moves landing from other budgets', () => {
    const carries: CarryRow[] = [{ budget_id: 'other', period_start: '2026-11-25', kind: 'move', to_budget_id: 'b1', amount: 80_000, lands_on: '2026-12-25' }]
    expect(summarise(budget({ carries }), '2026-12-25').carriedIn).toBe(80_000 + 1_000_000)
  })

  it('steps periods by offset', () => {
    expect(summariseOffset(budget(), '2026-12-30', -1).period).toEqual({ start: '2026-11-25', end: '2026-12-24' })
  })
})

it('achievedPct', () => {
  expect(achievedPct(1_120_000, 1_000_000)).toBe(12)
  expect(achievedPct(900_000, 1_000_000)).toBeNull()
})
