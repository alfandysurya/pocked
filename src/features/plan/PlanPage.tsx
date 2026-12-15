import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, ErrorText, Field, PillLink, useAction } from '../../ui/forms'
import { BudgetIcon } from '../../ui/palette'
import { formatIdr, parseIdr } from '../../domain/money'
import { formatRange, ordinal } from '../../domain/dates'
import { periodStartsIn } from '../../domain/plan'
import { periodFor } from '../../domain/period'
import { today } from '../../data/session'
import { nameOf, useLedger, type Ledger } from '../../data/hooks'
import { formatDay } from '../budgets/parts'
import { AllocationBar } from './AllocationBar'
import { planFor, type Plan } from './model'
import { saveIncome } from './actions'
import { IncomeEye, useIncomeMask } from '../../ui/hideIncome'

/** Plan view (FR-2.10): income for the plan period, allocated to budgets and contributions. */
export default function PlanPage() {
  const l = useLedger()
  const [offset, setOffset] = useState(0)
  if (!l) return <p className="text-muted">Loading…</p>
  const plan = planFor(l, today(), offset)
  return (
    <div className="pk-stagger flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Plan <span className="text-muted">· {formatRange(plan.period.start, plan.period.end)}</span></h1>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous plan period" onClick={() => setOffset(offset - 1)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-track">‹</button>
          <button type="button" onClick={() => setOffset(0)} disabled={offset === 0} className="min-h-11 rounded-full px-3 text-sm font-medium hover:bg-track disabled:text-muted">This period</button>
          <button type="button" aria-label="Next plan period" disabled={offset >= 1} onClick={() => setOffset(offset + 1)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-track disabled:opacity-30">›</button>
        </div>
      </header>
      <p className="-mt-2 text-sm text-muted">
        {l.profiles.get(l.me ?? '')?.default_payday_day === 1 ? 'Plan periods follow the calendar month.' : `Plan periods follow your payday (the ${ordinal(l.profiles.get(l.me ?? '')?.default_payday_day ?? 25)}).`} <Link to="/settings" className="font-medium underline">Change</Link>
      </p>
      <IncomeCard key={`${plan.period.start}:${plan.income?.amount ?? ''}`} plan={plan} />
      <AllocationCard plan={plan} />
      <LinesCard l={l} plan={plan} />
    </div>
  )
}

function IncomeCard({ plan }: { plan: Plan }) {
  const [editing, setEditing] = useState(plan.income === null)
  const [value, setValue] = useState(plan.income ? String(plan.income.amount) : '')
  const { busy, error, setError, run } = useAction()
  const mask = useIncomeMask()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = parseIdr(value)
    if (parsed === null) return setError('Enter your income for this period.')
    void run(async () => { await saveIncome(plan.period.start, parsed, plan.income); setEditing(false) })
  }
  if (!editing && plan.income) {
    return (
      <Card className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">Income this plan period</p>
          <p className="mt-1 flex items-center gap-1">
            <span className="amount text-3xl font-semibold sm:text-4xl">{mask(formatIdr(plan.income.amount))}</span>
            <IncomeEye />
          </p>
        </div>
        <PillButton variant="secondary" onClick={() => setEditing(true)}>Change</PillButton>
      </Card>
    )
  }
  const prev = plan.previousIncome
  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Income this plan period" hint="Only you can see your income. It is what you plan to spread across your budgets.">
          {(id) => <AmountInput id={id} value={value} onChange={setValue} />}
        </Field>
        {prev && !value ? (
          <button type="button" className="self-start text-sm font-medium underline" onClick={() => setValue(String(prev.amount))}>
            Use {mask(formatIdr(prev.amount))} from the period starting {formatDay(prev.period_start)}
          </button>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-2">
          <PillButton type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save income'}</PillButton>
          {plan.income ? <PillButton type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</PillButton> : null}
        </div>
      </form>
    </Card>
  )
}

function AllocationCard({ plan }: { plan: Plan }) {
  const a = plan.allocation
  const mask = useIncomeMask()
  const status = !plan.income ? { text: `${formatIdr(a.allocated)} planned`, sub: 'Enter your income to see what is left to allocate.', tone: '' }
    : a.unallocated > 0 ? { text: `${mask(formatIdr(a.unallocated))} unallocated`, sub: 'Give every rupiah a job: raise a budget or a contribution, or create a budget for it.', tone: '' }
      : a.unallocated < 0 ? { text: `Over-allocated by ${mask(formatIdr(-a.unallocated))}`, sub: 'Your budgets and contributions add up to more than your income.', tone: 'text-danger-strong' }
        : { text: 'Every rupiah is allocated', sub: 'Your income matches your budgets and contributions exactly.', tone: 'text-lime-strong' }
  return (
    <Card className="flex flex-col gap-4">
      <div>
        <p className={`amount text-xl font-semibold ${status.tone}`}>{status.text}</p>
        <p className="mt-1 text-sm text-muted">{status.sub}</p>
      </div>
      {a.segments.length ? <AllocationBar a={a} /> : null}
      <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
        <div><p className="text-muted">Allocated</p><p className="amount font-medium">{formatIdr(a.allocated)}</p></div>
        <div><p className="flex items-center gap-1 text-muted">Income <IncomeEye className="-my-2 h-8 w-8" /></p><p className="amount font-medium">{plan.income ? mask(formatIdr(a.income)) : 'Not set'}</p></div>
      </div>
    </Card>
  )
}

function LinesCard({ l, plan }: { l: Ledger; plan: Plan }) {
  if (!plan.lines.length) {
    return (
      <Card className="flex flex-col gap-3">
        <p className="font-medium">No budgets to plan yet</p>
        <p className="text-sm text-muted">Create budgets for what your income pays for, such as groceries, bills and savings.</p>
        <PillLink to="/budgets/new" variant="primary">New budget</PillLink>
      </Card>
    )
  }
  return (
    <Card>
      <h2 className="font-semibold">Where it goes</h2>
      <ul className="mt-1 divide-y divide-border">
        {plan.lines.map((line) => {
          const b = l.byId.get(line.id)!
          const input = l.inputs.get(line.id)!
          const shared = l.members.some((m) => m.budget_id === b.id && !m.removed_at && m.user_id !== b.owner_id)
          let sub: string
          if (line.basis === 'contribution') sub = `Your contribution · ${nameOf(l, b.owner_id)}’s shared budget`
          else {
            const starts = periodStartsIn(plan.period, input.rules, b.first_period_start)
            const range = starts.map((s) => { const p = periodFor(s, input.rules); return formatRange(p.start, p.end) }).join(' and ')
            sub = starts.length ? `${shared ? 'Shared, you plan the full amount' : 'Your budget'} · period ${range}` : 'No period of this budget starts in this plan period'
          }
          return (
            <li key={line.id} className="flex items-center gap-3 py-3">
              <BudgetIcon icon={b.icon} color={b.color} name={b.name} index={plan.lines.indexOf(line)} size={36} />
              <div className="min-w-0 flex-1">
                <Link to={`/budgets/${b.id}`} className="block truncate font-medium hover:underline">{b.name}</Link>
                <p className="text-xs text-muted">{sub}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="amount font-semibold">{formatIdr(line.amount)}</p>
                {line.basis === 'contribution' ? <Link to={`/budgets/${b.id}/members`} className="text-xs font-medium underline">Change</Link> : null}
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
