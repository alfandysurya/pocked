import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, ChipPicker, ErrorText, Field, PageHeader, Segmented, Select, TextInput, Toggle, useAction } from '../../ui/forms'
import { formatIdr, parseIdr } from '../../domain/money'
import { formatRange } from '../../domain/dates'
import { amountFor, summarise } from '../../domain/summary'
import { periodFor } from '../../domain/period'
import { today } from '../../data/session'
import { can, categoriesOf, isOwner, useLedger, type Ledger } from '../../data/hooks'
import type { AmountScope, Budget, EndRule } from '../../data/types'
import { BudgetIcon, COLORS, ColorPicker, IconPicker } from '../../ui/palette'
import { categoryColor } from './parts'
import { createBudget, currentRule, updateBudget, type BudgetDraft } from './actions'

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
  const ownerId = b?.owner_id ?? l.me ?? ''
  const cats = categoriesOf(l, ownerId, 'budget')
  const rule = b ? currentRule(l, b.id) : null
  const input = b ? l.inputs.get(b.id) : undefined
  const period = input ? periodFor(today(), input.rules) : null
  const startAmount = b && period ? amountFor(l.amounts.filter((a) => a.budget_id === b.id), period.start) : null
  const myDefault = l.profiles.get(l.me ?? '')?.default_payday_day ?? 25

  const [name, setName] = useState(b?.name ?? '')
  const [pickedCategory, setCategoryId] = useState<string | null>(b?.category_id ?? null)
  // Lists may still be loading on first render: default to the first category once they arrive
  const categoryId = pickedCategory ?? cats[0]?.id ?? null
  const [amount, setAmount] = useState(startAmount !== null ? String(startAmount) : '')
  const [scope, setScope] = useState<AmountScope>('onward')
  const [pickedPayday, setPaydayDay] = useState<number | null>(rule?.paydayDay ?? null)
  const paydayDay = pickedPayday ?? myDefault
  const [toFriday, setToFriday] = useState(rule?.toFriday ?? true)
  const [endRule, setEndRule] = useState<EndRule>(b?.end_rule ?? 'carry')
  const [moveTo, setMoveTo] = useState<string | null>(b?.move_to_budget_id ?? null)
  const [icon, setIcon] = useState<string | null>(b?.icon ?? null)
  // New budgets take the next palette colour after the user's existing ones
  const [color, setColor] = useState<string | null>(b?.color ?? COLORS[l.budgets.filter((x) => !x.archived_at).length % COLORS.length].key)
  const { busy, error, setError, run } = useAction()

  const parsed = parseIdr(amount)
  const targets = l.budgets.filter((x) => x.owner_id === ownerId && x.id !== b?.id && !x.archived_at)
  const amountChanged = b !== undefined && parsed !== null && parsed !== startAmount
  const preview = periodFor(today(), [{ effectiveFrom: '2000-01-01', paydayDay, toFriday }])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setError('Give the budget a name.')
    if (!categoryId) return setError('Pick a budget category.')
    if (parsed === null) return setError('Enter the amount for each period.')
    if (endRule === 'move' && !moveTo) return setError('Pick the budget that receives what is left.')
    const d: BudgetDraft = { name, categoryId, amount: parsed, paydayDay, toFriday, endRule, moveTo, icon, color }
    void run(async () => {
      if (b) { await updateBudget(l, b, d, scope); navigate(`/budgets/${b.id}`, { replace: true }) }
      else { const id = await createBudget(d); navigate(`/budgets/${id}`, { replace: true }) }
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PageHeader title={b ? `Edit ${b.name}` : 'New budget'} />
      <Card className="flex flex-col gap-4">
        <div className="flex items-end gap-3">
          <BudgetIcon icon={icon} color={color} name={name || 'B'} size={48} />
          <div className="min-w-0 flex-1">
            <Field label="Name">{(id) => <TextInput id={id} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Groceries" />}</Field>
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
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Budget category</p>
          {cats.length ? (
            <ChipPicker label="Budget category" value={categoryId} onChange={setCategoryId} options={cats.map((c) => ({ value: c.id, label: c.name, color: categoryColor(l, c) }))} />
          ) : <p className="text-sm text-muted">No budget categories yet.</p>}
          {isOwner(l, b?.id ?? '') || !b ? <Link to="/settings/categories/budget" className="text-xs font-medium underline">Edit budget categories</Link> : null}
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <Field label="Amount each period">{(id) => <AmountInput id={id} value={amount} onChange={setAmount} />}</Field>
        {amountChanged ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">Apply the new amount to</p>
            <Segmented label="Apply the new amount to" value={scope} onChange={setScope}
              options={[{ value: 'only', label: 'This period only' }, { value: 'onward', label: 'This and following' }]} />
            {period ? <p className="text-xs text-muted">This period is {formatRange(period.start, period.end)}. Past periods never change.</p> : null}
          </div>
        ) : null}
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

      <Card className="flex flex-col gap-3">
        <p className="text-sm font-medium">At the end of each period</p>
        <Segmented label="At the end of each period" value={endRule} onChange={setEndRule}
          options={[{ value: 'carry', label: 'Carry over' }, { value: 'move', label: 'Move to a budget' }]} />
        <p className="text-xs text-muted">
          {endRule === 'carry' ? 'What is left (or overspent) is added to the next period of this budget.'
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
      </Card>

      {b && input ? <CurrentNote l={l} b={b} /> : null}
      <ErrorText>{error}</ErrorText>
      <PillButton type="submit" block disabled={busy}>{busy ? 'Saving…' : b ? 'Save changes' : 'Create budget'}</PillButton>
      {b && isOwner(l, b.id) ? (
        <Link to={`/budgets/${b.id}/archive`} className="text-center text-sm font-medium text-danger-strong underline">Archive this budget</Link>
      ) : null}
    </form>
  )
}

function CurrentNote({ l, b }: { l: Ledger; b: Budget }) {
  const s = summarise(l.inputs.get(b.id)!, today())
  return <p className="text-center text-xs text-muted">Right now: {formatIdr(s.remainder)} left of {formatIdr(s.available)} this period.</p>
}
