// How a budget repeats: every period, every N payday periods, or until an end date. Pure; the server mirrors
// periodsBetween() and amountFor() in supabase/migrations/0010_repeat_budgets.sql.
import { nextPeriod, periodFor, type PaydayRule, type Ymd } from './period'

export type RepeatRow = {
  id: string; period_start: Ymd; amount: number; scope: 'only' | 'onward'; deleted_at?: string | null
  repeat_every?: number | null; repeat_from?: Ymd | null
}

/** How many periods the one starting at `start` is after the one holding `from`. */
export function periodsBetween(from: Ymd, start: Ymd, rules: PaydayRule[]): number {
  let p = periodFor(from, rules)
  let n = 0
  while (p.start < start && n < 1200) { p = nextPeriod(p, rules); n++ }
  return n
}

/** The onward row in force for the period starting at `start`. */
export const onwardRow = <T extends RepeatRow>(rows: T[], start: Ymd): T | undefined => rows
  .filter((r) => !r.deleted_at && r.scope === 'onward' && r.period_start <= start)
  .sort((a, b) => b.period_start.localeCompare(a.period_start))[0]

/** The amount an edit form starts from: a skipped period still shows the amount that repeats. */
export const editableAmount = (rows: RepeatRow[], start: Ymd): number =>
  (rows.find((r) => !r.deleted_at && r.scope === 'only' && r.period_start === start) ?? onwardRow(rows, start))?.amount ?? 0

export type AmountEdit = {
  /** First day of the current period: a new rhythm counts from here. */
  current: Ymd
  /** First day of the period the amount applies from (the current one or a later one). */
  start: Ymd
  amount: number
  scope: 'only' | 'onward'
  /** Every N periods; undefined leaves the rhythm as it is. */
  every?: number
}

/** The rows to write (changed, new or deleted) so the budget follows the edit. Past periods never change. */
export function amountEdit<T extends RepeatRow>(rows: T[], e: AmountEdit, make: () => Pick<T, 'id'>, now: string): (RepeatRow & { id: string })[] {
  const live: RepeatRow[] = rows.filter((r) => !r.deleted_at)
  const next = new Map(live.map((r) => [r.id, { ...r }]))
  const list = () => [...next.values()].filter((r) => !r.deleted_at)
  const slot = (start: Ymd, scope: 'only' | 'onward') => list().find((r) => r.period_start === start && r.scope === scope)
  const edited = editableAmount(live, e.start) !== e.amount

  if (e.every !== undefined && e.every !== (onwardRow(live, e.current)?.repeat_every ?? 1)) {
    const rhythm = e.every > 1 ? { repeat_every: e.every, repeat_from: e.current } : { repeat_every: null, repeat_from: null }
    if (!slot(e.current, 'onward')) {
      const id = make().id
      next.set(id, { id, period_start: e.current, scope: 'onward', amount: onwardRow(live, e.current)?.amount ?? 0, deleted_at: null })
    }
    for (const r of list()) if (r.scope === 'onward' && r.period_start >= e.current) Object.assign(r, rhythm)
  }
  if (edited) {
    const base = onwardRow(list(), e.start)
    const same = slot(e.start, e.scope)
    const id = same?.id ?? make().id
    next.set(id, {
      ...same, id, period_start: e.start, scope: e.scope, amount: e.amount, deleted_at: null,
      repeat_every: e.scope === 'onward' ? base?.repeat_every ?? null : null,
      repeat_from: e.scope === 'onward' ? base?.repeat_from ?? null : null,
    })
    if (e.scope === 'onward') {
      for (const r of list()) if (r.id !== id && (r.period_start > e.start || (r.period_start === e.start && r.scope === 'only'))) r.deleted_at = now
    }
  }
  const before = new Map(live.map((r) => [r.id, JSON.stringify(r)]))
  return [...next.values()].filter((r) => before.get(r.id) !== JSON.stringify(r))
}

/** After a payday change, amounts set for later periods keep their place in line (the 2nd period from now stays the
 *  2nd). Returns the moved rows with their new start. */
export function realign<T extends RepeatRow>(rows: T[], from: PaydayRule[], to: PaydayRule[], today: Ymd): { row: T; start: Ymd }[] {
  const current = periodFor(today, from).start
  return rows.filter((r) => !r.deleted_at && r.period_start > current).flatMap((row) => {
    let p = periodFor(today, to)
    for (let i = periodsBetween(current, row.period_start, from); i > 0; i--) p = nextPeriod(p, to)
    return p.start === row.period_start ? [] : [{ row, start: p.start }]
  })
}
