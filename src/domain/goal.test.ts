import { describe, expect, it } from 'vitest'
import { goalProgress, periodsUntil, suggestPerPeriod } from './goal'
import type { PaydayRule } from './period'

const r25: PaydayRule[] = [{ effectiveFrom: '2000-01-01', paydayDay: 25, toFriday: false }]
const today = '2026-12-15' // period 25 Nov – 24 Dec

describe('periodsUntil', () => {
  it('counts periods that start after this one, up to the date', () => {
    expect(periodsUntil(today, '2026-12-24', r25)).toBe(0)
    expect(periodsUntil(today, '2026-12-25', r25)).toBe(1)
    expect(periodsUntil(today, '2027-06-30', r25)).toBe(7) // 25 Dec … 25 Jun
  })
})

describe('suggestPerPeriod', () => {
  it('spreads the target over this period and the ones before the date, rounded up to Rp 1.000', () => {
    expect(suggestPerPeriod(20_000_000, r25, today, '2027-06-30')).toBe(2_500_000)
    expect(suggestPerPeriod(9_000_000, r25, today, '2027-01-31')).toBe(3_000_000) // now, 25 Dec, 25 Jan
    expect(suggestPerPeriod(1_000_001, r25, today, '2026-12-20')).toBe(1_001_000)
  })
  it('has nothing to suggest for a past date', () => {
    expect(suggestPerPeriod(1_000_000, r25, today, '2026-12-01')).toBeNull()
  })
})

describe('goalProgress', () => {
  it('reports progress and what is still needed per period', () => {
    const g = goalProgress(6_500_000, 20_000_000, r25, today, '2027-06-30')
    expect(g).toEqual({ saved: 6_500_000, target: 20_000_000, pct: 32, reached: false, periodsLeft: 7, perPeriod: 1_929_000 })
  })
  it('caps at 100% once reached and stops suggesting', () => {
    const g = goalProgress(21_000_000, 20_000_000, r25, today, '2027-06-30')
    expect(g.pct).toBe(100)
    expect(g.reached).toBe(true)
    expect(g.perPeriod).toBeNull()
  })
  it('works without a date, and never goes below 0%', () => {
    expect(goalProgress(-50_000, 1_000_000, r25, today, null)).toMatchObject({ pct: 0, periodsLeft: null, perPeriod: null })
  })
})
