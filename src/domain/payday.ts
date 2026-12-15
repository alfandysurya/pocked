// Changing a budget's payday (FR-2.x), as rule rows in budget_paydays. Two kinds of change:
// - 'onward': a new day of the month from the next payday on (the current period stretches or shrinks to it);
// - 'once': one payday moves to an exact date, then the usual day comes back. Stored as two rules, so the
//   server's period_for() needs no change: rule A (the date's day, no Friday shift) from tomorrow, and rule B
//   (the usual rule again) from the day after the later of the new date and the usual payday it replaces.
import { addDays, paydayIn, type PaydayRule, type Ymd } from './period'

export type PaydayChange = { kind: 'onward'; paydayDay: number; toFriday: boolean } | { kind: 'once'; date: Ymd }

/** The rule that applies once any one-off date has passed: the latest one. */
export const baseRule = (rules: PaydayRule[]) => [...rules].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom)).at(-1)

/** The usual payday, under `base`, closest to `date` and after `today`: the one a one-off date replaces. */
export function usualPaydayNear(base: PaydayRule, date: Ymd, today: Ymd): Ymd {
  const [y, m] = date.split('-').map(Number)
  const days = (a: Ymd, b: Ymd) => Math.abs(Date.parse(a) - Date.parse(b))
  return [-1, 0, 1]
    .map((k) => { const t = new Date(Date.UTC(y, m - 1 + k, 1)); return paydayIn(t.getUTCFullYear(), t.getUTCMonth() + 1, base) })
    .filter((p) => p > today)
    .sort((a, b) => days(a, date) - days(b, date))[0]
}

/** Earliest and latest date allowed for a one-off payday: from tomorrow, and within 20 days of the usual one. */
export function onceRange(rules: PaydayRule[], today: Ymd): { min: Ymd; max: Ymd; usual: Ymd } {
  const base = baseRule(rules)!
  const usual = usualPaydayNear(base, addDays(today, 1), today)
  const lo = addDays(usual, -20)
  return { min: lo > today ? lo : addDays(today, 1), max: addDays(usual, 20), usual }
}

/** The rules a budget should have after the change. Rules that start before tomorrow stay as they are. */
export function applyPaydayChange(rules: PaydayRule[], change: PaydayChange, today: Ymd): PaydayRule[] {
  const from = addDays(today, 1)
  const base = baseRule(rules)
  if (!base) throw new Error('A budget needs at least one payday rule')
  const kept = rules.filter((r) => r.effectiveFrom < from)
  if (change.kind === 'onward') return [...kept, { effectiveFrom: from, paydayDay: change.paydayDay, toFriday: change.toFriday }]
  if (change.date < from) throw new Error('A one-off payday must be after today')
  const usual = usualPaydayNear(base, change.date, today)
  const later = change.date > usual ? change.date : usual
  // Rule A starts after the usual payday before this one, and at most 27 days before the date, so it
  // catches neither that payday nor the same day a month earlier.
  const [uy, um] = usual.split('-').map(Number)
  const t = new Date(Date.UTC(uy, um - 2, 1))
  const prev = paydayIn(t.getUTCFullYear(), t.getUTCMonth() + 1, base)
  const aFrom = [from, addDays(change.date, -27), addDays(prev, 1)].sort().at(-1)!
  const out = [...kept]
  if (aFrom > from) out.push({ effectiveFrom: from, paydayDay: base.paydayDay, toFriday: base.toFriday })
  out.push({ effectiveFrom: aFrom, paydayDay: Number(change.date.slice(8)), toFriday: false })
  out.push({ effectiveFrom: addDays(later, 1), paydayDay: base.paydayDay, toFriday: base.toFriday })
  return out
}
