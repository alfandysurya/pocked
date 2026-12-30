// Builds the plan for one plan period from the ledger (FR-2.10). The maths is in domain/plan.ts.
import { allocate, DEFAULT_PAYDAY, planLines, planPeriod, planRule, type Allocation, type PlanBudget, type PlanLine } from '../../domain/plan'
import { baseRule } from '../../domain/payday'
import { nextPeriod, periodFor, prevPeriod, type Period, type Ymd } from '../../domain/period'
import type { Ledger } from '../../data/hooks'
import type { Income } from '../../data/types'

export type Plan = {
  period: Period
  lines: PlanLine[]
  income: Income | null
  /** The most recent income before this period, offered as a starting point. */
  previousIncome: Income | null
  allocation: Allocation
}

export function planFor(l: Ledger, date: Ymd, offset = 0): Plan {
  const payday = l.profiles.get(l.me ?? '')?.default_payday_day ?? DEFAULT_PAYDAY
  // Follow a budget of yours on the usual payday, so a payday moved for one month (Settings > Payday) moves the plan too.
  const own = l.budgets.find((b) => b.owner_id === l.me && !b.archived_at && baseRule(l.inputs.get(b.id)?.rules ?? [])?.paydayDay === payday)
  const rules = own ? l.inputs.get(own.id)!.rules : [planRule(payday)]
  let period = own ? periodFor(date, rules) : planPeriod(date, payday)
  for (let i = 0; i < offset; i++) period = nextPeriod(period, rules)
  for (let i = 0; i > offset; i--) period = prevPeriod(period, rules)
  const budgets: PlanBudget[] = []
  for (const b of l.budgets) {
    const input = l.inputs.get(b.id)
    const m = l.myMembership.get(b.id)
    // A budget that ended by itself still belongs to the plans of its own periods
    if ((b.archived_at && !(b.ends_on && offset < 0)) || !input || !m) continue
    budgets.push({
      id: b.id, name: b.name, color: b.color, icon: b.icon, owned: b.owner_id === l.me,
      contribution: m.contribution ?? 0, rules: input.rules, firstPeriodStart: b.first_period_start, amounts: input.amounts, endsOn: b.ends_on,
    })
  }
  const lines = planLines(budgets, period)
  const income = l.incomes.find((i) => i.period_start === period.start) ?? null
  const previousIncome = l.incomes.filter((i) => i.period_start < period.start)
    .sort((a, b) => b.period_start.localeCompare(a.period_start))[0] ?? null
  return { period, lines, income, previousIncome, allocation: allocate(income?.amount ?? 0, lines) }
}
