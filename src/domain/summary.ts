// Remainders per budget and period, computed from synced rows (TSD "Remainder and carries").
// remainder = amount + carried in + top-ups + transfers in − expenses − transfers out.
// Closed periods use the server's carries rows; a period that has none yet gets a provisional
// carry from the budget's current end rule.
import { periodsBetween } from './repeat'
import { addDays, nextPeriod, periodFor, prevPeriod, type PaydayRule, type Period, type Ymd } from './period'

export type AmountRow = {
  period_start: Ymd; amount: number; scope: 'only' | 'onward'; deleted_at?: string | null
  repeat_every?: number | null; repeat_from?: Ymd | null
}
export type TxRow = { type: 'expense' | 'topup' | 'transfer_out' | 'transfer_in'; amount: number; date: Ymd; deleted_at?: string | null }
export type CarryRow = { budget_id: string; period_start: Ymd; kind: 'carry' | 'move' | 'close'; to_budget_id: string | null; amount: number; lands_on: Ymd | null; deleted_at?: string | null }

export type BudgetInput = {
  id: string
  firstPeriodStart: Ymd
  endRule: 'carry' | 'move'
  rules: PaydayRule[]
  /** The period holding this date is the last one; null or absent = it never ends. */
  endsOn?: Ymd | null
  amounts: AmountRow[]
  transactions: TxRow[]
  /** Carries rows of this budget and rows that land in it. */
  carries: CarryRow[]
}

export type PeriodSummary = {
  period: Period
  amount: number
  carriedIn: number
  topups: number
  spent: number
  transfersIn: number
  transfersOut: number
  remainder: number
  /** Money available this period before spending. */
  available: number
  /** carriedIn includes an estimate because the previous period is not closed on the server yet. */
  provisional: boolean
}

/** Amount for the period starting at `periodStart`: an 'only' row wins, else the latest 'onward' row at or before it.
 *  0 in a period the budget skips, or after it has ended. */
export function amountFor(rows: AmountRow[], periodStart: Ymd, rules: PaydayRule[], endsOn?: Ymd | null): number {
  if (endsOn && periodStart > endsOn) return 0
  const live = rows.filter((r) => !r.deleted_at)
  const only = live.find((r) => r.scope === 'only' && r.period_start === periodStart)
  if (only) return only.amount
  const onward = live.filter((r) => r.scope === 'onward' && r.period_start <= periodStart)
    .sort((a, b) => b.period_start.localeCompare(a.period_start))
  const row = onward[0]
  if (!row) return 0
  const every = row.repeat_every ?? 1
  if (every > 1 && row.repeat_from && periodsBetween(row.repeat_from, periodStart, rules) % every !== 0) return 0
  return row.amount
}

export function sums(txs: TxRow[], p: Period) {
  const s = { topups: 0, spent: 0, transfersIn: 0, transfersOut: 0 }
  for (const t of txs) {
    if (t.deleted_at || t.date < p.start || t.date > p.end) continue
    if (t.type === 'expense') s.spent += t.amount
    else if (t.type === 'topup') s.topups += t.amount
    else if (t.type === 'transfer_in') s.transfersIn += t.amount
    else s.transfersOut += t.amount
  }
  return s
}

const MAX_PROVISIONAL_DEPTH = 240

/** Summary of the budget's period containing `date`. Periods before the first one start empty. */
export function summarise(b: BudgetInput, date: Ymd): PeriodSummary {
  return summariseAt(b, periodFor(date, b.rules), 0)
}

function summariseAt(b: BudgetInput, period: Period, depth: number): PeriodSummary {
  const carries = b.carries.filter((c) => !c.deleted_at)
  let carriedIn = carries
    .filter((c) => c.to_budget_id === b.id && c.lands_on && c.lands_on >= period.start && c.lands_on <= period.end)
    .reduce((n, c) => n + c.amount, 0)
  let provisional = false
  if (period.start > b.firstPeriodStart) {
    const prev = prevPeriod(period, b.rules)
    const closed = carries.some((c) => c.budget_id === b.id && c.period_start === prev.start)
    if (!closed && depth < MAX_PROVISIONAL_DEPTH) {
      const r = summariseAt(b, prev, depth + 1).remainder
      // carry, or a move whose remainder is not positive (overspend always stays, FR-2.7)
      if (b.endRule === 'carry' || r <= 0) carriedIn += r
      provisional = true
    }
  }
  const amount = period.end < b.firstPeriodStart ? 0 : amountFor(b.amounts, period.start, b.rules, b.endsOn)
  const s = sums(b.transactions, period)
  const available = amount + carriedIn + s.topups + s.transfersIn
  return { period, amount, carriedIn, ...s, available, remainder: available - s.spent - s.transfersOut, provisional }
}

/** The budget's period `offset` steps from the one containing `date` (0 = current, −1 = previous). */
export function periodAtOffset(date: Ymd, rules: PaydayRule[], offset: number): Period {
  let p = periodFor(date, rules)
  for (let i = 0; i < offset; i++) p = nextPeriod(p, rules)
  for (let i = 0; i > offset; i--) p = prevPeriod(p, rules)
  return p
}

/** Summary of the period `offset` steps from today's. */
export function summariseOffset(b: BudgetInput, date: Ymd, offset: number): PeriodSummary {
  return summariseAt(b, periodAtOffset(date, b.rules, offset), 0)
}

/** "+12% achieved" for a budget past its amount (FR-2.8); null otherwise. */
export function achievedPct(remainder: number, amount: number): number | null {
  if (amount <= 0 || remainder <= amount) return null
  return Math.round(((remainder - amount) / amount) * 100)
}

/** The period a new budget starts in: the one containing its creation date. */
export const firstPeriodStart = (created: Ymd, rules: PaydayRule[]) => periodFor(created, rules).start

/** The day after `d`: a payday edit takes effect from there (M0 rule, see period.ts). */
export const dayAfter = (d: Ymd) => addDays(d, 1)
