import { describe, expect, it } from 'vitest'
import { amountEdit, editableAmount, periodsBetween, realign, type RepeatRow } from './repeat'
import { nextPeriod, periodFor } from './period'
import { amountFor, summarise } from './summary'
import { planLines } from './plan'

const rules = [{ effectiveFrom: '2026-06-25', paydayDay: 25, toFriday: true }]
const now = '2026-12-30T00:00:00Z'
const current = '2026-12-25'
/** Starts of `n` periods from the one holding `d`. */
const starts = (d: string, n: number, r = rules) => { const out = [periodFor(d, r)]; while (out.length < n) out.push(nextPeriod(out[out.length - 1], r)); return out.map((p) => p.start) }
let ids = 0
const make = () => ({ id: `new${++ids}` })
const apply = (rows: RepeatRow[], e: Parameters<typeof amountEdit>[1]) => {
  const m = new Map(rows.map((r) => [r.id, r]))
  for (const r of amountEdit(rows, e, make, now)) m.set(r.id, r)
  return [...m.values()]
}
const plain: RepeatRow[] = [{ id: 'a', period_start: '2026-06-25', amount: 100, scope: 'onward' }]
const amounts = (rows: RepeatRow[], from: string, n: number, endsOn?: string) => starts(from, n).map((s) => amountFor(rows, s, rules, endsOn))

describe('repeat', () => {
  it('counts periods across a payday change', () => {
    expect(periodsBetween('2026-06-25', '2026-06-25', rules)).toBe(0)
    expect(periodsBetween('2026-06-25', current, rules)).toBe(6)
    const changed = [...rules, { effectiveFrom: '2026-12-31', paydayDay: 1, toFriday: false }]
    expect(periodsBetween(current, '2027-02-01', changed)).toBe(2)
  })
  it('gives rows without the new columns the same amounts as before', () => expect(amounts(plain, '2026-06-25', 8)).toEqual(Array(8).fill(100)))
  it('every 2 periods counts from the current one and leaves the past alone', () => {
    const rows = apply(plain, { current, start: current, amount: 100, scope: 'onward', every: 2 })
    expect(amounts(rows, '2026-10-26', 8)).toEqual([100, 100, 100, 0, 100, 0, 100, 0])
    expect(editableAmount(rows, starts(current, 2)[1])).toBe(100)
    // back to every period, one period later
    const back = apply(rows, { current: '2027-01-25', start: '2027-01-25', amount: 100, scope: 'onward', every: 1 })
    expect(amounts(back, current, 4)).toEqual([100, 100, 100, 100])
  })
  it('a new amount keeps the rhythm', () => {
    const rows = apply(apply(plain, { current, start: current, amount: 100, scope: 'onward', every: 2 }), { current: '2027-01-25', start: '2027-01-25', amount: 300, scope: 'onward' })
    expect(amounts(rows, current, 4)).toEqual([100, 0, 300, 0])
  })
  it('sets a later period only, or from a later period on', () => {
    expect(amounts(apply(plain, { current, start: '2027-01-25', amount: 5, scope: 'only' }), current, 3)).toEqual([100, 5, 100])
    expect(amounts(apply(plain, { current, start: '2027-01-25', amount: 5, scope: 'onward' }), current, 3)).toEqual([100, 5, 5])
  })
  it('writes nothing when nothing changed', () => expect(amountEdit(plain, { current, start: current, amount: 100, scope: 'onward', every: 1 }, make, now)).toEqual([]))
  it('gives nothing after the end', () => expect(amounts(plain, current, 3, current)).toEqual([100, 0, 0]))
  it('an ended budget shows only what is left until it is closed, and leaves the next plan', () => {
    const input = { id: 'b', firstPeriodStart: current, endRule: 'carry' as const, rules, endsOn: current, amounts: plain, transactions: [{ type: 'expense' as const, amount: 30, date: '2026-12-28' }], carries: [] }
    expect(summarise(input, '2027-01-26')).toMatchObject({ amount: 0, carriedIn: 70, remainder: 70 })
    const plan = { id: 'b', name: 'b', color: null, icon: null, owned: true, contribution: 0, rules, firstPeriodStart: current, amounts: plain, endsOn: current }
    expect(planLines([plan], periodFor(current, rules))[0].amount).toBe(100)
    expect(planLines([plan], periodFor('2027-01-26', rules))).toEqual([])
  })
  it('later amounts keep their place when the payday moves', () => {
    const rows: RepeatRow[] = [...plain, { id: 'o', period_start: '2027-02-25', amount: 9, scope: 'only' }]
    const to = [...rules, { effectiveFrom: '2026-12-31', paydayDay: 1, toFriday: false }]
    expect(realign(rows, rules, to, '2026-12-30')).toEqual([{ row: rows[1], start: '2027-02-01' }])
  })
})
