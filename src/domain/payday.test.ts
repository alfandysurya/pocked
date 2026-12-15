import { describe, expect, it } from 'vitest'
import { applyPaydayChange, onceRange } from './payday'
import { paydaysAround, periodFor, type PaydayRule } from './period'

const r25: PaydayRule[] = [{ effectiveFrom: '2026-01-01', paydayDay: 25, toFriday: true }]
const today = '2026-12-15'

describe('applyPaydayChange', () => {
  it('moves the payday from the next one on', () => {
    const rules = applyPaydayChange(r25, { kind: 'onward', paydayDay: 28, toFriday: true }, today)
    expect(periodFor(today, rules)).toEqual({ start: '2026-11-25', end: '2026-12-27' })
    expect(periodFor('2027-01-10', rules)).toEqual({ start: '2026-12-28', end: '2027-01-27' })
    expect(periodFor('2026-11-10', rules)).toEqual(periodFor('2026-11-10', r25))
  })
  it('moves one payday earlier, then the usual day comes back', () => {
    const rules = applyPaydayChange(r25, { kind: 'once', date: '2026-12-22' }, today)
    expect(periodFor(today, rules)).toEqual({ start: '2026-11-25', end: '2026-12-21' })
    expect(periodFor('2026-12-25', rules)).toEqual({ start: '2026-12-22', end: '2027-01-24' })
    expect(periodFor('2027-02-01', rules)).toEqual({ start: '2027-01-25', end: '2027-02-24' })
  })
  it('moves one payday later', () => {
    const rules = applyPaydayChange(r25, { kind: 'once', date: '2026-12-29' }, today)
    expect(periodFor(today, rules)).toEqual({ start: '2026-11-25', end: '2026-12-28' })
    expect(periodFor('2027-01-05', rules)).toEqual({ start: '2026-12-29', end: '2027-01-24' })
  })
  it('only ever adds the one date', () => {
    const rules = applyPaydayChange(r25, { kind: 'once', date: '2026-12-22' }, '2026-11-01')
    const days = paydaysAround('2026-12-15', rules)
    expect(days).toContain('2026-11-25')
    expect(days).toContain('2026-12-22')
    expect(days).not.toContain('2026-11-22')
    expect(days).not.toContain('2026-12-25')
    expect(days).toContain('2027-01-25')
  })
  it('a second one-off replaces the first and keeps the usual day', () => {
    const once = applyPaydayChange(r25, { kind: 'once', date: '2026-12-22' }, today)
    const again = applyPaydayChange(once, { kind: 'once', date: '2026-12-23' }, today)
    expect(periodFor('2026-12-24', again)).toEqual({ start: '2026-12-23', end: '2027-01-24' })
    expect(paydaysAround('2026-12-15', again)).not.toContain('2026-12-22')
  })
  it('keeps rules that already started', () => {
    const rules = applyPaydayChange(r25, { kind: 'onward', paydayDay: 1, toFriday: false }, today)
    expect(rules[0]).toEqual(r25[0])
  })
})

describe('onceRange', () => {
  it('allows dates around the next usual payday', () => {
    expect(onceRange(r25, today)).toEqual({ min: '2026-12-16', max: '2027-01-14', usual: '2026-12-25' })
  })
})
