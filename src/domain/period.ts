// Payday periods. Pure and framework-free; mirrored by period_for() in
// supabase/migrations/0004_rls_rpc.sql, and both run the same fixture.
export type Ymd = string // 'YYYY-MM-DD'
/** One budget_paydays row. Rule i governs paydays in [effectiveFrom_i, effectiveFrom_i+1);
 *  the first rule also covers everything before it. A payday edit stores the day after the
 *  edit as effectiveFrom, so the current period stretches or shrinks to the new payday. */
export type PaydayRule = { effectiveFrom: Ymd; paydayDay: number; toFriday: boolean }
export type Period = { start: Ymd; end: Ymd }

const toDate = (s: Ymd) => new Date(s + 'T00:00:00Z')
const ymd = (d: Date): Ymd => d.toISOString().slice(0, 10)
export const addDays = (s: Ymd, n: number): Ymd => ymd(new Date(toDate(s).getTime() + n * 864e5))

/** Payday in a month (1-12): day clamped to the month's last day, then back to Friday on a weekend. */
export function paydayIn(year: number, month: number, rule: Pick<PaydayRule, 'paydayDay' | 'toFriday'>): Ymd {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const d = new Date(Date.UTC(year, month - 1, Math.min(rule.paydayDay, last)))
  const dow = d.getUTCDay()
  if (rule.toFriday && dow === 6) d.setUTCDate(d.getUTCDate() - 1)
  if (rule.toFriday && dow === 0) d.setUTCDate(d.getUTCDate() - 2)
  return ymd(d)
}

/** Paydays within about three months either side of `date`, sorted. */
export function paydaysAround(date: Ymd, rules: PaydayRule[]): Ymd[] {
  if (rules.length === 0) throw new Error('A budget needs at least one payday rule')
  const sorted = [...rules].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
  const [y, m] = date.split('-').map(Number)
  const out = new Set<Ymd>()
  for (let k = -3; k <= 3; k++) {
    const t = new Date(Date.UTC(y, m - 1 + k, 1))
    sorted.forEach((r, i) => {
      const p = paydayIn(t.getUTCFullYear(), t.getUTCMonth() + 1, r)
      const lo = i === 0 ? '' : r.effectiveFrom
      const hi = sorted[i + 1]?.effectiveFrom ?? '9999-12-31'
      if (p >= lo && p < hi) out.add(p)
    })
  }
  return [...out].sort()
}

/** The period containing `date`: [last payday <= date, next payday - 1]. */
export function periodFor(date: Ymd, rules: PaydayRule[]): Period {
  const paydays = paydaysAround(date, rules)
  const start = paydays.findLast((p) => p <= date)
  const next = paydays.find((p) => p > date)
  if (!start || !next) throw new Error(`No payday around ${date}`)
  return { start, end: addDays(next, -1) }
}

export const nextPeriod = (p: Period, rules: PaydayRule[]) => periodFor(addDays(p.end, 1), rules)
export const prevPeriod = (p: Period, rules: PaydayRule[]) => periodFor(addDays(p.start, -1), rules)
