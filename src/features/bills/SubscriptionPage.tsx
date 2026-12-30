// /bills/:id: change, pause or end a subscription. Charges already recorded stay as they are.
import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, Field, PageHeader, SaveBar, TextInput, useAction } from '../../ui/forms'
import { toast } from '../../ui/Toast'
import { parseIdr } from '../../domain/money'
import { addDays } from '../../domain/period'
import { useGoBack } from '../../app/navMemory'
import { today } from '../../data/session'
import { can, nameOf, useLedger, type Ledger } from '../../data/hooks'
import type { Subscription } from '../../data/types'
import { useWhere, WhereFields } from '../tx/where'
import { endSubscription, pauseSubscription, restoreSubscription, resumeSubscription, updateSubscription } from './actions'
import { mayEditSub, nextOf, stoppedReason } from './model'
import { ExpenseRepeatField, type ExpenseRepeat } from './RepeatField'
import { SubFields } from './SubFields'

export default function SubscriptionPage() {
  const { id } = useParams()
  const l = useLedger()
  if (!l) return <p className="text-muted">Loading…</p>
  const s = l.subscriptions.find((x) => x.id === id && !x.deleted_at)
  if (!s) return <div className="flex flex-col gap-4"><PageHeader title="Subscription" /><p className="text-muted">This subscription has ended.</p></div>
  // Remounted when it is paused or resumed, so the form starts from the new state
  return <SubscriptionForm key={`${s.id}:${s.paused_from}`} l={l} s={s} />
}

function SubscriptionForm({ l, s }: { l: Ledger; s: Subscription }) {
  const goBack = useGoBack()
  const [day] = useState(today)
  const archived = Boolean(l.byId.get(s.budget_id)?.archived_at)
  const readOnly = !mayEditSub(l, s)
  const why = stoppedReason(l, s, day)
  const budgets = l.budgets.filter((b) => (!b.archived_at && can(l, b.id, 'add_expense')) || (!archived && b.id === s.budget_id))
  const where = useWhere(l, 'expense', budgets, s, s.budget_id)
  // While paused, the date it would be charged next. A varying price has today's charge listed under "Enter the amount"
  const [next] = useState(() => nextOf(l, { ...s, paused_from: null }, s.varies ? addDays(day, 1) : day))
  const [amount, setAmount] = useState(String(s.amount))
  const [name, setName] = useState(s.name)
  const [icon, setIcon] = useState(s.icon)
  const [varies, setVaries] = useState(s.varies)
  const [date, setDate] = useState(next ?? '')
  const [repeat, setRepeat] = useState<ExpenseRepeat>({ unit: s.unit, every: s.every, endsOn: s.ends_on })
  const { busy, error, setError, run } = useAction()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = parseIdr(amount)
    if (!n) return setError('Enter an amount above zero.')
    const { budgetId, categoryId } = where
    if (!budgetId) return setError('Pick a budget.')
    if (!categoryId) return setError('Pick a category.')
    if (!name.trim()) return setError('Give it a name.')
    if (!date) return setError('Pick the next charge date.')
    if (date < day) return setError('The next charge can’t be in the past.')
    if (repeat.endsOn && repeat.endsOn < date) return setError('It ends before the next charge. Pick a later end date.')
    void run(async () => {
      await updateSubscription(s, { budgetId, categoryId, name, icon, amount: n, varies, date, repeat }, next, archived)
      goBack()
      toast('Changes saved', { action: { label: 'Undo', run: () => restoreSubscription(s) } })
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PageHeader title={s.name} />
      {why ? <p className="rounded-input bg-orange/15 px-4 py-3 text-sm font-medium">{why === 'Budget archived' ? 'Its budget is archived. Pick another budget to go on.' : why === 'Ended' ? 'It has ended. Pick a new date to start it again.' : why}</p> : null}
      <fieldset disabled={readOnly || busy} className="flex flex-col gap-4">
        <Card className="flex flex-col gap-4">
          <Field label={varies ? 'Usual amount' : 'Amount'}>{(id) => <AmountInput id={id} value={amount} onChange={setAmount} />}</Field>
          <WhereFields l={l} where={where} />
        </Card>
        <Card className="flex flex-col gap-4">
          <Field label="Next charge">{(id) => <TextInput id={id} type="date" value={date} min={day} max="2999-12-31" onChange={(e) => setDate(e.target.value)} />}</Field>
          <ExpenseRepeatField value={repeat} from={date || day} onChange={(r) => { if (r) setRepeat(r) }} />
          <SubFields name={name} onName={setName} icon={icon} onIcon={setIcon} varies={varies} onVaries={setVaries} />
        </Card>
        {readOnly ? null : (
          <div className="grid grid-cols-2 gap-3">
            <PillButton type="button" variant="secondary" disabled={busy || archived}
              onClick={() => void run(async () => {
                if (s.paused_from) await resumeSubscription(s)
                else { await pauseSubscription(s); toast(`${s.name} paused`, { action: { label: 'Undo', run: () => restoreSubscription(s) } }) }
              })}>{s.paused_from ? 'Resume' : 'Pause'}</PillButton>
            <PillButton type="button" variant="secondary" className="text-danger-strong" disabled={busy}
              onClick={() => void run(async () => {
                await endSubscription(s)
                goBack()
                toast(`${s.name} ended`, { action: { label: 'Undo', run: () => restoreSubscription(s) } })
              })}>End</PillButton>
          </div>
        )}
      </fieldset>
      <p className="text-center text-xs text-muted">Added by {nameOf(l, s.created_by)}. Recorded charges stay as they are.</p>
      {readOnly ? null : <SaveBar error={error}><PillButton type="submit" block disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</PillButton></SaveBar>}
    </form>
  )
}
