import { describe, expect, it } from 'vitest'
import { nextPeriod, paydayIn, periodFor, prevPeriod, type PaydayRule } from './period'

const rule = (paydayDay: number, toFriday = true, effectiveFrom = '2000-01-01'): PaydayRule => ({ effectiveFrom, paydayDay, toFriday })

// Same cases as supabase/tests/04_periods_carries.test.sql
const cases: [string, PaydayRule[], string, string, string][] = [
  ['25, December', [rule(25)], '2026-12-10', '2026-11-25', '2026-12-24'],
  ['25 Oct is a Sunday, paid Fri 23 Oct', [rule(25)], '2026-10-24', '2026-10-23', '2026-11-24'],
  ['31 clamps to February, both weekends', [rule(31)], '2026-02-15', '2026-01-30', '2026-02-26'],
  ['1 Mar is a Sunday, paid Fri 27 Feb', [rule(1)], '2026-02-28', '2026-02-27', '2026-03-31'],
  ['no Friday rule', [rule(1, false)], '2026-03-01', '2026-03-01', '2026-03-31'],
  ['leap year', [rule(29)], '2028-02-29', '2028-02-29', '2028-03-28'],
  ['28 Feb 2027 is a Sunday', [rule(29)], '2027-02-20', '2027-01-29', '2027-02-25'],
  ['payday changed 25 -> 1 on 10 Dec', [rule(25), rule(1, true, '2026-12-11')], '2026-12-20', '2026-11-25', '2026-12-31'],
]

describe('periodFor', () => {
  it.each(cases)('%s', (_name, rules, date, start, end) => {
    expect(periodFor(date, rules)).toEqual({ start, end })
  })

  it('keeps past periods when the payday changes', () => {
    const rules = [rule(25), rule(1, true, '2026-12-11')]
    expect(periodFor('2026-11-01', rules)).toEqual({ start: '2026-10-23', end: '2026-11-24' })
    expect(periodFor('2027-01-15', rules)).toEqual({ start: '2027-01-01', end: '2027-01-31' })
  })

  it('steps to neighbouring periods', () => {
    const p = periodFor('2026-12-10', [rule(25)])
    expect(nextPeriod(p, [rule(25)])).toEqual({ start: '2026-12-25', end: '2027-01-24' })
    expect(prevPeriod(p, [rule(25)])).toEqual({ start: '2026-10-23', end: '2026-11-24' })
  })

  it('periods tile without gaps for two years', () => {
    let p = periodFor('2026-01-01', [rule(31)])
    for (let i = 0; i < 24; i++) {
      const n = nextPeriod(p, [rule(31)])
      expect(new Date(n.start).getTime() - new Date(p.end).getTime()).toBe(864e5)
      p = n
    }
  })
})

describe('paydayIn', () => {
  it('moves Saturday and Sunday back to Friday', () => {
    expect(paydayIn(2026, 7, rule(25))).toBe('2026-07-24') // Sat
    expect(paydayIn(2026, 10, rule(25))).toBe('2026-10-23') // Sun
    expect(paydayIn(2026, 10, rule(25, false))).toBe('2026-10-25')
  })
})
