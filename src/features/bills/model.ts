// What the Bills screens show, worked out from the ledger: recorded charges plus the ones still to come.
import { addDays, type Ymd } from '../../domain/period'
import { chargesBetween, nextCharge } from '../../domain/schedule'
import { can, type Ledger } from '../../data/hooks'
import type { Permissions, Subscription, Transaction } from '../../data/types'

export type Charge = {
  key: string; sub: Subscription; date: Ymd; amount: number
  /** The recorded expense; absent while the charge is still to come. */
  tx?: Transaction
  /** Its price varies and its day has come: the person has to enter the amount. */
  enter: boolean
}

/** Why a subscription is not being charged, or null when it is. */
export function stoppedReason(l: Ledger, s: Subscription, day: Ymd): string | null {
  if (l.byId.get(s.budget_id)?.archived_at) return 'Budget archived'
  const m = l.members.find((x) => x.budget_id === s.budget_id && x.user_id === s.created_by)
  if (!m || m.removed_at || !(m.role === 'owner' || (m.permissions as Permissions).add_expense)) return 'Added by someone who left'
  if (s.paused_from) return 'Paused'
  if (!nextOf(l, s, day)) return 'Ended'
  return null
}

const taken = (l: Ledger, s: Subscription) => (d: Ymd) => l.charges.has(`${s.id}:${d}`)

/** The next charge that is not recorded yet, from `day` on. */
export const nextOf = (l: Ledger, s: Subscription, day: Ymd) => nextCharge(s, day, taken(l, s))

const byDate = (a: Charge, b: Charge) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name)
const upcoming = (s: Subscription, date: Ymd, day: Ymd): Charge => ({ key: `${s.id}:${date}`, sub: s, date, amount: s.amount, enter: s.varies && date <= day })
const live = (l: Ledger, day: Ymd) => l.subscriptions.filter((s) => {
  if (s.deleted_at) return false
  const why = stoppedReason(l, s, day)
  // A paused or ended one may still have a charge waiting from before
  return why === null || why === 'Paused' || why === 'Ended'
})

function waiting(l: Ledger, s: Subscription, from: Ymd, to: Ymd): Ymd[] {
  const first = l.byId.get(s.budget_id)?.first_period_start ?? from
  return chargesBetween(s, from > first ? from : first, to).filter((d) => !l.charges.has(`${s.id}:${d}`))
}

/** Every charge dated from `from` to `to`: recorded ones at what was paid, the rest at the expected price. */
export function chargesIn(l: Ledger, from: Ymd, to: Ymd, day: Ymd): Charge[] {
  const subs = new Map(l.subscriptions.map((s) => [s.id, s]))
  const paid = l.transactions.flatMap((t): Charge[] => {
    const sub = t.subscription_id ? subs.get(t.subscription_id) : undefined
    return sub && t.date >= from && t.date <= to ? [{ key: t.id, sub, date: t.date, amount: t.amount, tx: t, enter: false }] : []
  })
  return [...paid, ...live(l, day).flatMap((s) => waiting(l, s, from, to).map((d) => upcoming(s, d, day)))].sort(byDate)
}

/** Charges whose price varies and whose day has come, oldest first. */
export const toEnter = (l: Ledger, day: Ymd): Charge[] => live(l, day)
  .filter((s) => s.varies && can(l, s.budget_id, 'add_expense'))
  .flatMap((s) => waiting(l, s, s.starts_on, day).map((d) => upcoming(s, d, day))).sort(byDate)

/** The next charge of each running subscription, soonest first. */
export const nextCharges = (l: Ledger, day: Ymd): Charge[] => l.subscriptions
  .filter((s) => !s.deleted_at && stoppedReason(l, s, day) === null)
  .flatMap((s) => {
    // Today's charge of a varying price is listed under toEnter()
    const d = nextOf(l, s, s.varies ? addDays(day, 1) : day)
    return d ? [upcoming(s, d, day)] : []
  }).sort(byDate)

/** May the user change or end it? Its budget may be archived: then only the person who added it. */
export const mayEditSub = (l: Ledger, s: Subscription) =>
  (s.created_by === l.me && (can(l, s.budget_id, 'add_expense') || Boolean(l.byId.get(s.budget_id)?.archived_at))) || can(l, s.budget_id, 'edit_others')

const short = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const long = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** "Today", "Tomorrow", "Sat, 2 Jan", or with the year when it is far away. */
export function whenLabel(d: Ymd, day: Ymd): string {
  if (d === day) return 'Today'
  if (d === addDays(day, 1)) return 'Tomorrow'
  const x = new Date(d + 'T00:00:00Z')
  return d > addDays(day, 300) ? long.format(x) : short.format(x)
}
