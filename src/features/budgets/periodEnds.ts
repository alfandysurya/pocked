// Which change a period-end entry offers (FR-2.6, TSD "Undo and change"): only the latest entry
// of the budget, while the period it landed in is still open. A move can be undone (it becomes a
// carry into the same budget); a positive carry can move instead. Negative carries and close
// entries offer nothing. The server (set_carry_rule) checks the same rules.
import { periodFor, type PaydayRule, type Ymd } from '../../domain/period'

type Entry = { id: string; budget_id: string; period_start: Ymd; kind: 'carry' | 'move' | 'close'; amount: number; lands_on: Ymd | null; deleted_at?: string | null }

export type EntryAction = 'undo_move' | 'move_instead'

export function entryAction(entries: Entry[], e: Entry, rules: PaydayRule[], today: Ymd): EntryAction | null {
  if (e.deleted_at || e.kind === 'close' || !e.lands_on) return null
  const later = entries.some((x) => !x.deleted_at && x.budget_id === e.budget_id && x.period_start > e.period_start)
  if (later) return null
  if (periodFor(e.lands_on, rules).end < today) return null
  if (e.kind === 'move') return 'undo_move'
  return e.amount > 0 ? 'move_instead' : null
}
