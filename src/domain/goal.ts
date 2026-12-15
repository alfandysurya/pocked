// Savings goals (a budget with a target). Pure: the screens feed it the budget's balance and payday rules.
import { nextPeriod, periodFor, type PaydayRule, type Ymd } from './period'

/** Rounds up to the next Rp 1.000, so a suggestion is a number people would actually type. */
const roundUp = (n: number) => Math.ceil(n / 1000) * 1000

/** How many periods start after `date`'s period and on or before `until` (at most 600, 50 years of months). */
export function periodsUntil(date: Ymd, until: Ymd, rules: PaydayRule[]): number {
  let p = periodFor(date, rules)
  let n = 0
  while (n < 600) {
    p = nextPeriod(p, rules)
    if (p.start > until) break
    n++
  }
  return n
}

export type GoalProgress = {
  saved: number
  target: number
  /** 0–100, capped. */
  pct: number
  reached: boolean
  /** Periods still to come before the target date; null without a date. */
  periodsLeft: number | null
  /** What to add each remaining period to reach the target on time; null without a date, when reached or overdue. */
  perPeriod: number | null
}

/** Progress of a goal. `saved` is the budget's balance now (this period's amount and carries included). */
export function goalProgress(saved: number, target: number, rules: PaydayRule[], today: Ymd, goalDate: Ymd | null | undefined): GoalProgress {
  const reached = saved >= target
  const pct = target > 0 ? Math.max(0, Math.min(100, Math.floor((saved / target) * 100))) : 0
  const periodsLeft = goalDate ? periodsUntil(today, goalDate, rules) : null
  const perPeriod = !reached && periodsLeft ? roundUp((target - Math.max(saved, 0)) / periodsLeft) : null
  return { saved, target, pct, reached, periodsLeft, perPeriod }
}

/** Amount per period for a new goal so it reaches `target` by `goalDate`, counting the first period. */
export function suggestPerPeriod(target: number, rules: PaydayRule[], today: Ymd, goalDate: Ymd): number | null {
  if (goalDate < today) return null
  return roundUp(target / (periodsUntil(today, goalDate, rules) + 1))
}
