// Plan view maths (FR-2.10, TSD "Plan view"). Pure: the screen feeds it rows from Dexie.
// The plan follows the user's own payday (profiles.default_payday_day, moved to Friday on a
// weekend). Allocated = the amount of every active budget the user owns + their contribution
// to each shared budget they belong to but do not own.
import { nextPeriod, periodFor, type PaydayRule, type Period, type Ymd } from './period'
import { amountFor, type AmountRow } from './summary'

export const DEFAULT_PAYDAY = 25

/** The plan rule for a payday day of the month (null = 25), moved to Friday on a weekend. */
export const planRule = (paydayDay: number | null | undefined): PaydayRule =>
  ({ effectiveFrom: '2000-01-01', paydayDay: paydayDay ?? DEFAULT_PAYDAY, toFriday: true })

/** The plan period containing `date` for a payday day of the month (null = 25). */
export function planPeriod(date: Ymd, paydayDay: number | null | undefined): Period {
  return periodFor(date, [planRule(paydayDay)])
}

/** Starts of the budget's periods that begin inside `plan` (usually one; none or two when paydays differ). */
export function periodStartsIn(plan: Period, rules: PaydayRule[], firstPeriodStart: Ymd): Ymd[] {
  const out: Ymd[] = []
  let p = periodFor(plan.start, rules)
  if (p.start < plan.start) p = nextPeriod(p, rules)
  while (p.start <= plan.end) {
    if (p.start >= firstPeriodStart) out.push(p.start)
    p = nextPeriod(p, rules)
  }
  return out
}

/** The budget's amount for its period (or periods) starting inside the plan period. */
export function budgetAmountInPlan(plan: Period, rules: PaydayRule[], firstPeriodStart: Ymd, amounts: AmountRow[], endsOn?: Ymd | null): number {
  return periodStartsIn(plan, rules, firstPeriodStart).reduce((n, s) => n + amountFor(amounts, s, rules, endsOn), 0)
}

export type PlanLine = {
  id: string
  name: string
  color: string | null
  icon: string | null
  /** Owned budgets count their full amount; shared ones the user only belongs to count their contribution. */
  basis: 'amount' | 'contribution'
  amount: number
}

export type PlanSegment = PlanLine & {
  /** Width on the bar, out of 100. */
  pct: number
  /** Share of income for the legend; null when there is no income yet. */
  incomePct: number | null
}

export type Allocation = {
  income: number
  allocated: number
  /** income − allocated: positive is unallocated, negative is over-allocated. */
  unallocated: number
  /** Lines with an amount above 0, each with its share of the bar (income, or allocated when that is larger). */
  segments: PlanSegment[]
  /** Share of the bar left unallocated (0 when over-allocated). */
  gapPct: number
}

/** Whole-number percentages of `whole` that add up to 100 when the parts fill it (largest remainder). */
export function percentages(parts: number[], whole: number): number[] {
  if (whole <= 0) return parts.map(() => 0)
  const exact = parts.map((p) => (p / whole) * 100)
  const floors = exact.map(Math.floor)
  const target = Math.round(exact.reduce((a, b) => a + b, 0))
  let left = target - floors.reduce((a, b) => a + b, 0)
  const order = exact.map((e, i) => [e - floors[i], i] as const).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) { if (left <= 0) break; floors[i]++; left-- }
  return floors
}

export function allocate(income: number, lines: PlanLine[]): Allocation {
  const allocated = lines.reduce((n, l) => n + l.amount, 0)
  const unallocated = income - allocated
  const shown = lines.filter((l) => l.amount > 0)
  const whole = Math.max(income, allocated)
  const gap = Math.max(unallocated, 0)
  const pcts = percentages([...shown.map((l) => l.amount), gap], whole)
  return {
    income, allocated, unallocated,
    segments: shown.map((l, i) => ({ ...l, pct: pcts[i], incomePct: income > 0 ? (income >= allocated ? pcts[i] : Math.round((l.amount / income) * 100)) : null })),
    gapPct: pcts[shown.length],
  }
}

export type PlanBudget = {
  id: string
  name: string
  color: string | null
  icon: string | null
  /** The user owns it (private or shared); otherwise they are a member who contributes. */
  owned: boolean
  contribution: number
  rules: PaydayRule[]
  firstPeriodStart: Ymd
  amounts: AmountRow[]
  /** The budget's last period holds this date; it leaves later plans. */
  endsOn?: Ymd | null
}

/** One plan line per active budget: owned budgets at their amount, others at the user's contribution. */
export function planLines(budgets: PlanBudget[], plan: Period): PlanLine[] {
  return budgets.filter((b) => !b.endsOn || plan.start <= b.endsOn).map((b) => ({
    id: b.id, name: b.name, color: b.color, icon: b.icon,
    basis: b.owned ? 'amount' : 'contribution',
    amount: b.owned ? budgetAmountInPlan(plan, b.rules, b.firstPeriodStart, b.amounts, b.endsOn) : b.contribution,
  }))
}
