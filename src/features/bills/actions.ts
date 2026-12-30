import { newId, push, stamp } from '../../data/sync'
import { currentUserId, today } from '../../data/session'
import type { Subscription, Transaction } from '../../data/types'
import type { Ymd } from '../../domain/period'
import { chargeId } from '../../domain/schedule'
import type { ExpenseRepeat } from './RepeatField'

export type SubDraft = { budgetId: string; categoryId: string; name: string; icon: string | null; amount: number; varies: boolean; date: Ymd; repeat: ExpenseRepeat }

function meOrThrow() {
  const me = currentUserId()
  if (!me) throw new Error('Sign in first.')
  return me
}

const chargeRow = async (s: Subscription, date: Ymd, amount: number, me: string, deleted: boolean): Promise<Transaction> => ({
  id: await chargeId(s.id, date), budget_id: s.budget_id, type: 'expense', category_id: s.category_id, amount, date, note: s.name,
  transfer_id: null, created_by: me, deleted_at: deleted ? new Date().toISOString() : null, updated_at: stamp(),
  subscription_id: s.id, charge_on: date,
})

/** Saves a subscription. A first charge dated today or earlier is recorded right away, also offline; the server
 *  records the later ones. Returns how to undo it. */
export async function addSubscription(d: SubDraft): Promise<() => Promise<void>> {
  const me = meOrThrow()
  const sub: Subscription = {
    id: newId(), budget_id: d.budgetId, category_id: d.categoryId, name: d.name.trim(), icon: d.icon, amount: d.amount, varies: d.varies,
    unit: d.repeat.unit, every: d.repeat.every, starts_on: d.date, ends_on: d.repeat.endsOn, charges_from: d.date, paused_from: null,
    created_by: me, deleted_at: null, updated_at: stamp(),
  }
  const first = d.date <= today() ? await chargeRow(sub, d.date, d.amount, me, false) : null
  await push([{ table: 'subscriptions', row: sub }, ...(first ? [{ table: 'transactions' as const, row: first }] : [])])
  return () => {
    const deleted_at = new Date().toISOString()
    return push([{ table: 'subscriptions', row: { ...sub, deleted_at, updated_at: stamp() } },
      ...(first ? [{ table: 'transactions' as const, row: { ...first, deleted_at, updated_at: stamp() } }] : [])])
  }
}

/** Changes the charges that are still to come; recorded ones stay as they are. `next` is the next charge as it was. */
export async function updateSubscription(s: Subscription, d: SubDraft, next: Ymd | null, wasArchived: boolean): Promise<void> {
  const moved = d.date !== next || d.repeat.unit !== s.unit || d.repeat.every !== s.every
  await push([{ table: 'subscriptions', row: {
    ...s, budget_id: d.budgetId, category_id: d.categoryId, name: d.name.trim(), icon: d.icon, amount: d.amount, varies: d.varies,
    unit: d.repeat.unit, every: d.repeat.every, ends_on: d.repeat.endsOn,
    // A new rhythm is counted from the next charge; an unchanged one keeps its first date (the 31st stays the 31st)
    ...(moved ? { starts_on: d.date, charges_from: d.date }
      : wasArchived && d.budgetId !== s.budget_id && s.charges_from < today() ? { charges_from: today() } : {}),
    updated_at: stamp(),
  } }])
}

const patch = (s: Subscription, p: Partial<Subscription>) => push([{ table: 'subscriptions', row: { ...s, ...p, updated_at: stamp() } }])

export const restoreSubscription = (before: Subscription) => patch(before, {})
export const pauseSubscription = (s: Subscription) => patch(s, { paused_from: today() })
/** Charges start again from today; the paused time is not filled in. */
export const resumeSubscription = (s: Subscription) => patch(s, { paused_from: null, charges_from: s.charges_from > today() ? s.charges_from : today() })
export const endSubscription = (s: Subscription) => patch(s, { deleted_at: new Date().toISOString() })

/** Records a charge whose price varies. `skip` marks it as dealt with, without an expense. */
export async function enterCharge(s: Subscription, date: Ymd, amount: number, skip = false): Promise<void> {
  await push([{ table: 'transactions', row: await chargeRow(s, date, amount, meOrThrow(), skip) }])
}
