// Builds the plan for one plan period from the ledger (FR-2.10). The maths is in domain/plan.ts.
import { allocate, planLines, planPeriod, type Allocation, type PlanBudget, type PlanLine } from '../../domain/plan'
import { nextPeriod, prevPeriod, type Period, type Ymd } from '../../domain/period'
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
  const payday = l.profiles.get(l.me ?? '')?.default_payday_day
  let period = planPeriod(date, payday)
  const rules = [{ effectiveFrom: '2000-01-01', paydayDay: payday ?? 25, toFriday: true }]
  for (let i = 0; i < offset; i++) period = nextPeriod(period, rules)
  for (let i = 0; i > offset; i--) period = prevPeriod(period, rules)
  const budgets: PlanBudget[] = []
  for (const b of l.budgets) {
    const input = l.inputs.get(b.id)
    const m = l.myMembership.get(b.id)
    if (b.archived_at || !input || !m) continue
    budgets.push({
      id: b.id, name: b.name, color: b.color, icon: b.icon, owned: b.owner_id === l.me,
      contribution: m.contribution ?? 0, rules: input.rules, firstPeriodStart: b.first_period_start, amounts: input.amounts,
    })
  }
  const lines = planLines(budgets, period)
  const income = l.incomes.find((i) => i.period_start === period.start) ?? null
  const previousIncome = l.incomes.filter((i) => i.period_start < period.start)
    .sort((a, b) => b.period_start.localeCompare(a.period_start))[0] ?? null
  return { period, lines, income, previousIncome, allocation: allocate(income?.amount ?? 0, lines) }
}
