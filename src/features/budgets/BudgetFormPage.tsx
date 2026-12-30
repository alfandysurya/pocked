import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, ChipPicker, Field, PageHeader, SaveBar, Segmented, Select, TextInput, Toggle, useAction } from '../../ui/forms'
import { formatIdr, parseIdr } from '../../domain/money'
import { formatDate, formatRange } from '../../domain/dates'
import { editableAmount, onwardRow } from '../../domain/repeat'
import { RepeatField, repeatFrom, repeatValue } from './RepeatField'
import { summarise } from '../../domain/summary'
import { nextPeriod, periodFor, type Period, type Ymd } from '../../domain/period'
import { today } from '../../data/session'
import { can, categoriesOf, isOwner, useLedger, type Ledger } from '../../data/hooks'
import type { AmountScope, Budget, EndRule } from '../../data/types'
import { BudgetIcon, COLORS, ColorPicker, IconPicker } from '../../ui/palette'
import { categoryColor } from './parts'
import { createBudget, currentRule, updateBudget, type BudgetDraft } from './actions'
import { goalProgress, suggestPerPeriod } from '../../domain/goal'

export default function BudgetFormPage() {
  const { id } = useParams()
  const l = useLedger()
  if (!l) return <p className="text-muted">Loading…</p>
  const b = id ? l.byId.get(id) : undefined
  if (id && !b) return <><PageHeader title="Budget" /><p className="mt-4 text-muted">This budget is not available.</p></>
  if (b && !can(l, b.id, 'settings')) return <><PageHeader title={b.name} /><p className="mt-4 text-muted">You do not have permission to change this budget.</p></>
  return <BudgetForm key={b?.id ?? 'new'} l={l} b={b} />
}

function BudgetForm({ l, b }: { l: Ledger; b?: Budget }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [kind, setKind] = useState<'spending' | 'goal'>(b ? (b.goal_amount ? 'goal' : 'spending') : params.get('kind') === 'goal' ? 'goal' : 'spending')
  const isGoal = kind === 'goal'
  const [target, setTarget] = useState(b?.goal_amount ? String(b.goal_amount) : '')
  const [goalDate, setGoalDate] = useState(b?.goal_date ?? '')
  const ownerId = b?.owner_id ?? l.me ?? ''
  const cats = categoriesOf(l, ownerId, 'budget')
  const rule = b ? currentRule(l, b.id) : null
  const input = b ? l.inputs.get(b.id) : undefined
  const period = input ? periodFor(today(), input.rules) : null
  const rows = b ? l.amounts.filter((a) => a.budget_id === b.id) : []
  const startAmount = b && period ? editableAmount(rows, period.start) : null
  const myDefault = l.profiles.get(l.me ?? '')?.default_payday_day ?? 25

  const [name, setName] = useState(b?.name ?? '')
  const [pickedCategory, setCategoryId] = useState<string | null>(b?.category_id ?? null)
  // Lists may still be loading on first render: default to the first category once they arrive
  // A new goal starts in a savings category when the list has one
  const savingsCat = cats.find((c) => /saving|tabungan/i.test(c.name))?.id
  const categoryId = pickedCategory ?? (isGoal && !b ? savingsCat : undefined) ?? cats[0]?.id ?? null
  const [amount, setAmount] = useState(startAmount !== null ? String(startAmount) : '')
  const [scope, setScope] = useState<AmountScope>('onward')
  const [from, setFrom] = useState<Ymd | null>(null)
  const [repeat, setRepeat] = useState(() => repeatFrom((period && onwardRow(rows, period.start)?.repeat_every) || 1, b?.ends_on ?? null, period))
  const [pickedPayday, setPaydayDay] = useState<number | null>(rule?.paydayDay ?? null)
  const paydayDay = pickedPayday ?? myDefault
  const [toFriday, setToFriday] = useState(rule?.toFriday ?? true)
  const [endRule, setEndRule] = useState<EndRule>(b?.end_rule ?? 'carry')
  const [moveTo, setMoveTo] = useState<string | null>(b?.move_to_budget_id ?? null)
  const [icon, setIcon] = useState<string | null>(b?.icon ?? null)
  // New budgets take the next palette colour after the user's existing ones
  const [color, setColor] = useState<string | null>(b?.color ?? (params.get('kind') === 'goal' ? 'yellow' : COLORS[l.budgets.filter((x) => !x.archived_at).length % COLORS.length].key))
  const { busy, error, setError, run } = useAction()

  const parsed = parseIdr(amount)
  const targets = l.budgets.filter((x) => x.owner_id === ownerId && x.id !== b?.id && !x.archived_at && !x.ends_on)
  const amountChanged = b !== undefined && parsed !== null && parsed !== startAmount
  const preview = periodFor(today(), [{ effectiveFrom: '2000-01-01', paydayDay, toFriday }])

  // The end date is the owner's to set, so other members do not see Repeat
  const showRepeat = !isGoal && (!b || isOwner(l, b.id))
  const current = period ?? preview
  const once = !isGoal && repeat.mode === 'once'
  const stored = repeatValue(repeat, current)
  // The periods a new amount can start from: this one and the next 11, up to the budget's end
  const starts: Period[] = [current]
  if (input) while (starts.length < 12) starts.push(nextPeriod(starts[starts.length - 1], input.rules))
  const open = starts.filter((p) => isGoal || !stored.endsOn || p.start <= stored.endsOn)
  const start = open.find((p) => p.start === from) ?? current

  const parsedTarget = parseIdr(target)
  const rulesNow = input?.rules ?? [{ effectiveFrom: '2000-01-01', paydayDay, toFriday }]
  const suggestion = !isGoal || !parsedTarget || !goalDate ? null
    : b && input ? goalProgress(summarise(input, today()).remainder, parsedTarget, rulesNow, today(), goalDate).perPeriod
      : suggestPerPeriod(parsedTarget, rulesNow, today(), goalDate)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError(isGoal ? 'Give the goal a name.' : 'Give the budget a name.')
    if (isGoal && !parsedTarget) return setError('Enter the amount you want to save.')
    if (isGoal && goalDate && goalDate <= today()) return setError('Pick a target date after today.')
    if (!categoryId) return setError('Pick a budget category.')
    if (parsed === null) return setError(isGoal ? 'Enter how much to add each period (0 is fine).' : once ? 'Enter the amount.' : 'Enter the amount for each period.')
    if (!isGoal && endRule === 'move' && !moveTo) return setError('Pick the budget that receives what is left.')
    const d: BudgetDraft = {
      name, categoryId, amount: parsed, paydayDay, toFriday, endRule: isGoal ? 'carry' : endRule, moveTo: isGoal ? null : moveTo, icon, color,
      goalAmount: isGoal ? parsedTarget : null, goalDate: isGoal && goalDate ? goalDate : null,
      repeat: showRepeat ? stored : undefined, amountFrom: start.start,
    }
    void run(async () => {
      if (b) { await updateBudget(l, b, d, once ? 'onward' : scope); navigate(`/budgets/${b.id}`, { replace: true }) }
      else { const id = await createBudget(d); navigate(`/budgets/${id}`, { replace: true }) }
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PageHeader title={b ? `Edit ${b.name}` : isGoal ? 'New savings goal' : 'New budget'} />
      <div className="flex flex-col gap-1.5">
        <Segmented label="Budget type" value={kind} onChange={setKind}
          options={[{ value: 'spending', label: 'Spending' }, { value: 'goal', label: 'Savings goal' }]} />
        <p className="px-1 text-xs text-muted">{isGoal ? 'Money you put aside for something, like a trip. It fills up towards a target.' : 'Money you spend from each period, like groceries or bills.'}</p>
      </div>
      <Card className="flex flex-col gap-4">
        <div className="flex items-end gap-3">
          <BudgetIcon icon={icon} color={color} name={name || 'B'} size={48} />
          <div className="min-w-0 flex-1">
            <Field label="Name">{(id) => <TextInput id={id} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={isGoal ? 'Japan trip' : 'Groceries'} />}</Field>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Icon</p>
          <IconPicker label="Icon" value={icon} onChange={setIcon} name={name} />
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Colour</p>
          <ColorPicker label="Colour" value={color} onChange={setColor} />
        </div>
        {isGoal ? null : <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Budget category</p>
          {cats.length ? (
            <ChipPicker label="Budget category" value={categoryId} onChange={setCategoryId} options={cats.map((c) => ({ value: c.id, label: c.name, color: categoryColor(l, c) }))} />
          ) : <p className="text-sm text-muted">No budget categories yet.</p>}
          {isOwner(l, b?.id ?? '') || !b ? <Link to="/settings/categories/budget" className="text-xs font-medium underline">Edit budget categories</Link> : null}
          {(categoryId && categoryId === savingsCat) || /saving|tabung/i.test(name) ? (
            <p className="mt-1 rounded-2xl bg-yellow/25 px-3 py-2 text-xs">
              Saving up for something specific?{' '}
              <button type="button" onClick={() => setKind('goal')} className="font-semibold underline">Make it a goal</button>{' '}
              to get a target, a date and a progress ring.
            </p>
          ) : null}
        </div>}
      </Card>

      <Card className="flex flex-col gap-4">
        {isGoal ? (
          <>
            <Field label="Target">{(id) => <AmountInput id={id} value={target} onChange={setTarget} />}</Field>
            <Field label="Target date (optional)" hint="When you want to have it saved by.">
              {(id) => <TextInput id={id} type="date" value={goalDate} min={today()} max="2999-12-31" onChange={(e) => setGoalDate(e.target.value)} />}
            </Field>
          </>
        ) : null}
        <Field label={isGoal ? 'Add each period' : once ? 'Amount' : 'Amount each period'} hint={isGoal ? 'Counts as allocated in your Plan. You can also add extra any time with Save.' : undefined}>
          {(id) => <AmountInput id={id} value={amount} onChange={setAmount} />}
        </Field>
        {suggestion !== null && suggestion !== parsed ? (
          <button type="button" onClick={() => setAmount(String(suggestion))} className="-mt-2 self-start rounded-input bg-lime/20 px-3 py-2 text-left text-sm">
            Add <b className="font-semibold">{formatIdr(suggestion)}</b> each period to reach {formatIdr(parsedTarget ?? 0)} by {formatDate(goalDate)}. <span className="font-semibold underline">Use this</span>
          </button>
        ) : null}
        {amountChanged && !once ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">Apply the new amount to</p>
            <Segmented label="Apply the new amount to" value={scope} onChange={setScope}
              options={start === current ? [{ value: 'only', label: 'This period only' }, { value: 'onward', label: 'This and following' }]
                : [{ value: 'only', label: 'That period only' }, { value: 'onward', label: 'That and following' }]} />
            <Select aria-label="Starting with" className="mt-1" value={start.start} onChange={(e) => setFrom(e.target.value)}>
              {open.map((p, i) => <option key={p.start} value={p.start}>{formatRange(p.start, p.end)}{i === 0 ? ' (now)' : ''}</option>)}
            </Select>
            <p className="text-xs text-muted">Past periods never change.</p>
          </div>
        ) : null}
        {showRepeat ? <RepeatField value={repeat} current={current} onChange={setRepeat} /> : null}
      </Card>

      <Card className="flex flex-col gap-3">
        <Field label="Payday (day of the month)" hint={b ? 'A new payday takes effect from tomorrow; past periods keep their dates.' : `First period: ${formatRange(preview.start, preview.end)}`}>
          {(id) => (
            <Select id={id} value={paydayDay} onChange={(e) => setPaydayDay(Number(e.target.value))}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}{d >= 29 ? ' (or the month’s last day)' : ''}</option>)}
            </Select>
          )}
        </Field>
        <Toggle label="Weekend payday moves to Friday" hint="If payday falls on Saturday or Sunday, the period starts on the Friday before." checked={toFriday} onChange={setToFriday} />
      </Card>

      {isGoal ? (
        <p className="px-1 text-xs text-muted">A goal always carries over: what you save keeps adding up. Other budgets can send their leftovers here with “Move to a budget”.</p>
      ) : <Card className="flex flex-col gap-3">
        <p className="text-sm font-medium">{once ? 'When it ends' : 'At the end of each period'}</p>
        <Segmented label={once ? 'When it ends' : 'At the end of each period'} value={endRule} onChange={setEndRule}
          options={[{ value: 'carry', label: once ? 'Ask me' : 'Carry over' }, { value: 'move', label: 'Move to a budget' }]} />
        <p className="text-xs text-muted">
          {once ? (endRule === 'carry' ? 'Home asks what to do with any money left.' : 'What is left moves to another budget.')
            : endRule === 'carry' ? 'What is left (or overspent) is added to the next period of this budget.'
            : 'What is left moves to another budget and this one restarts at its amount. Overspending always carries over.'}
        </p>
        {endRule === 'move' ? (
          targets.length ? (
            <Field label="Move what is left to">
              {(id) => (
                <Select id={id} value={moveTo ?? ''} onChange={(e) => setMoveTo(e.target.value || null)}>
                  <option value="">Pick a budget</option>
                  {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              )}
            </Field>
          ) : <p className="text-sm text-muted">Create another budget first, for example Savings.</p>
        ) : null}
      </Card>}

      {b && input ? <CurrentNote l={l} b={b} /> : null}
      {b && isOwner(l, b.id) ? (
        <Link to={`/budgets/${b.id}/archive`} className="text-center text-sm font-medium text-danger-strong underline">Archive or delete this {isGoal ? 'goal' : 'budget'}</Link>
      ) : null}
      <SaveBar error={error}>
        <PillButton type="submit" block disabled={busy}>{busy ? 'Saving…' : b ? 'Save changes' : isGoal ? 'Create goal' : 'Create budget'}</PillButton>
      </SaveBar>
    </form>
  )
}

function CurrentNote({ l, b }: { l: Ledger; b: Budget }) {
  const s = summarise(l.inputs.get(b.id)!, today())
  return <p className="text-center text-xs text-muted">Right now: {formatIdr(s.remainder)} left of {formatIdr(s.available)} this period.</p>
}
