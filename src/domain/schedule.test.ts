import { describe, expect, it } from 'vitest'
import { chargeDate, chargeId, chargesBetween, everyLabel, monthGrid, nextCharge, type Schedule } from './schedule'

const s = (x: Partial<Schedule> = {}): Schedule => ({ unit: 'month', every: 1, starts_on: '2026-12-31', charges_from: '2026-12-31', ...x })

describe('charge dates', () => {
  it('the 31st falls on the last day of short months, then on the 31st again', () => {
    expect([0, 1, 2, 3, 4].map((n) => chargeDate(s(), n))).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  })
  it('weeks, years and longer steps', () => {
    expect(chargeDate(s({ unit: 'week', every: 2 }), 1)).toBe('2027-01-14')
    expect(chargeDate(s({ unit: 'year', starts_on: '2028-02-29' }), 1)).toBe('2029-02-28')
    expect(chargeDate(s({ unit: 'year', starts_on: '2028-02-29' }), 4)).toBe('2032-02-29')
    expect(chargeDate(s({ every: 3 }), 1)).toBe('2027-03-31')
  })
  it('stops at the end date, included, and at a pause, excluded', () => {
    expect(chargesBetween(s({ ends_on: '2027-02-28' }), '2026-01-01', '2028-01-01')).toHaveLength(3)
    expect(chargesBetween(s({ paused_from: '2027-02-28' }), '2026-01-01', '2028-01-01')).toHaveLength(2)
  })
  it('does not fill in the time before charges_from', () => {
    expect(chargesBetween(s({ charges_from: '2027-03-01' }), '2026-01-01', '2027-04-30')).toEqual(['2027-03-31', '2027-04-30'])
  })
  it('next charge skips those already recorded', () => {
    expect(nextCharge(s(), '2026-12-31')).toBe('2026-12-31')
    expect(nextCharge(s(), '2026-12-31', (d) => d === '2026-12-31')).toBe('2027-01-31')
    expect(nextCharge(s({ ends_on: '2026-12-31' }), '2027-01-01')).toBeNull()
  })
})

it('labels', () => {
  expect(everyLabel(s())).toBe('Every month')
  expect(everyLabel(s({ every: 2, unit: 'week' }))).toBe('Every 2 weeks')
})

it('charge ids match charge_id() on the server', async () => {
  // Same value in supabase/tests/09_subscriptions.test.sql
  expect(await chargeId('cccccccc-0000-0000-0000-000000000001', '2026-06-30')).toBe('80741d3f-81a9-5ef3-a11a-4c7a6ae9233c')
})

it('month grid starts on Sunday and covers the month', () => {
  const g = monthGrid('2027-01')
  expect(g[0][0]).toBe('2026-12-27')
  expect(g).toHaveLength(6)
  expect(g.flat()).toContain('2027-01-31')
  expect(monthGrid('2026-02')).toHaveLength(4)
})
