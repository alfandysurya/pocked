import { isGoal } from '../goals/GoalParts'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, ErrorText, Field, PageHeader, SaveBar, TextInput, useAction } from '../../ui/forms'
import { formatIdr, parseIdr } from '../../domain/money'
import { useGoBack } from '../../app/navMemory'
import { today } from '../../data/session'
import { can, nameOf, useLedger, type Ledger } from '../../data/hooks'
import { db } from '../../data/db'
import type { Transaction } from '../../data/types'
import { useWhere, WhereFields } from './where'
import { ExpenseRepeatField, type ExpenseRepeat } from '../bills/RepeatField'
import { SubFields } from '../bills/SubFields'
import { autoIcon } from '../bills/SubIcon'
import { addSubscription } from '../bills/actions'
import { everyLabel } from '../../domain/schedule'
import { formatDate } from '../../domain/dates'
import { addTransaction, restoreTransaction, setTransactionDeleted, updateTransaction, type TxDraft } from './actions'
import { toast } from '../../ui/Toast'
import { MoveForm, TransferView, TypeSwitch } from '../transfers/MoveForm'

type Kind = 'expense' | 'topup'
const perm = (k: Kind): 'add_expense' | 'add_topup' => (k === 'expense' ? 'add_expense' : 'add_topup')

export default function TxFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const l = useLedger()
  if (!l) return <p className="text-muted">Loading…</p>
  if (!id) return params.get('type') === 'move' ? <MoveForm l={l} /> : <TxForm key={params.get('type') ?? ''} l={l} />
  const t = l.transactions.find((x) => x.id === id)
  if (!t) return <DeletedOrMissing id={id} l={l} />
  if (t.type === 'transfer_in' || t.type === 'transfer_out') return <TransferView key={t.id} l={l} t={t} />
  return <TxForm key={t.id} l={l} t={t} />
}

/** Writable when the user may edit this record: their own with the matching privilege, or edit_others. */
function mayEdit(l: Ledger, t: Transaction) {
  if (t.type !== 'expense' && t.type !== 'topup') return false
  return (t.created_by === l.me && can(l, t.budget_id, perm(t.type))) || can(l, t.budget_id, 'edit_others')
}

function TxForm({ l, t }: { l: Ledger; t?: Transaction }) {
  const goBack = useGoBack()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [kind, setKind] = useState<Kind>(t ? (t.type as Kind) : params.get('type') === 'topup' ? 'topup' : 'expense')
  // "Save" in the + menu opens a top-up limited to goals
  const onlyGoals = !t && params.get('goals') === '1'
  const usable = (k: Kind) => l.budgets.filter((b) => !b.archived_at && (!onlyGoals || k !== 'topup' || isGoal(b))
    && (can(l, b.id, perm(k)) || (t && t.budget_id === b.id && mayEdit(l, t))))
  const where = useWhere(l, kind, usable(kind), t ?? null, t?.budget_id ?? params.get('budget'))
  const { budgetId, categoryId } = where
  const [amount, setAmount] = useState(t ? String(t.amount) : '')
  const [date, setDate] = useState(t?.date ?? today())
  const [note, setNote] = useState(t?.note ?? '')
  // Repeat turns a new expense into a subscription: it gets a name and an icon instead of a note
  const asked = params.get('repeat')
  const [repeatSet, setRepeat] = useState<ExpenseRepeat | null>(!t && (asked === 'week' || asked === 'month' || asked === 'year') ? { unit: asked, every: 1, endsOn: null } : null)
  const repeat = !t && kind === 'expense' ? repeatSet : null
  const [pickedIcon, setIcon] = useState<string | null>(null)
  const icon = pickedIcon ?? autoIcon(note)
  const [varies, setVaries] = useState(false)
  const sub = t?.subscription_id ? l.subscriptions.find((x) => x.id === t.subscription_id && !x.deleted_at) : undefined
  const { busy, error, setError, run } = useAction()
  const readOnly = t ? !mayEdit(l, t) : false

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = parseIdr(amount)
    if (!parsed) return setError('Enter an amount above zero.')
    if (!budgetId) return setError('Pick a budget.')
    if (!categoryId) return setError('Pick a category.')
    if (!date) return setError('Pick a date.')
    if (repeat) {
      if (!note.trim()) return setError('Give it a name, such as Netflix.')
      if (note.trim().length > 60) return setError('Keep the name under 60 characters.')
      if (repeat.endsOn && repeat.endsOn < date) return setError('It ends before the first charge. Pick a later end date.')
      return void run(async () => {
        const undo = await addSubscription({ budgetId, categoryId, name: note, icon, amount: parsed, varies, date, repeat })
        localStorage.setItem('pocked:lastBudget', budgetId)
        goBack()
        toast(date <= today() ? `${note.trim()} added, ${formatIdr(parsed)} spent` : `${note.trim()} starts ${formatDate(date)}`, { action: { label: 'Undo', run: undo } })
      })
    }
    const d: TxDraft = { type: kind, budgetId, categoryId, amount: parsed, date, note }
    void run(async () => {
      const budgetName = l.byId.get(budgetId)?.name ?? 'the budget'
      if (t) {
        await updateTransaction(t, d)
        goBack()
        toast('Changes saved', { action: { label: 'Undo', run: () => restoreTransaction(t) } })
      } else {
        const added = await addTransaction(d)
        localStorage.setItem('pocked:lastBudget', budgetId)
        goBack()
        toast(`${formatIdr(parsed)} ${kind === 'expense' ? 'spent from' : 'added to'} ${budgetName}`, { action: { label: 'Undo', run: () => setTransactionDeleted(added, true) } })
      }
    })
  }

  if (!t && l.budgets.filter((b) => !b.archived_at).length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={kind === 'expense' ? 'Add expense' : 'Add top-up'} />
        <Card className="flex flex-col gap-3">
          <p>Create a budget first, then log what you spend from it.</p>
          <Link to="/budgets/new" className="font-medium underline">New budget</Link>
        </Card>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PageHeader title={t ? (readOnly ? 'Record' : kind === 'expense' ? 'Edit expense' : 'Edit top-up') : kind === 'expense' ? 'Add expense' : 'Add top-up'} />
      <fieldset disabled={readOnly || busy} className="flex flex-col gap-4">
        {!t ? <TypeSwitch value={kind} onChange={(k) => (k === 'move' ? navigate(`/tx/new?type=move${budgetId ? `&budget=${budgetId}` : ''}`, { replace: true }) : setKind(k))} /> : null}
        <Card className="flex flex-col gap-4">
          <Field label="Amount">{(id) => <AmountInput id={id} value={amount} onChange={setAmount} autoFocus={!t} />}</Field>
          <WhereFields l={l} where={where} />
        </Card>
        <Card className="flex flex-col gap-4">
          <Field label={repeat ? 'First charge' : 'Date'}>{(id) => <TextInput id={id} type="date" required value={date} max="2999-12-31" onChange={(e) => setDate(e.target.value)} />}</Field>
          {!t && kind === 'expense' ? <ExpenseRepeatField value={repeat} from={date || today()} optional onChange={setRepeat} /> : null}
          {sub ? (
            <Link to={`/bills/${sub.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-input border border-border px-4 text-sm">
              <span className="font-medium">Later charges</span>
              <span className="flex min-w-0 items-center gap-2 text-muted"><span className="truncate">{everyLabel(sub)}</span><span aria-hidden>›</span></span>
            </Link>
          ) : null}
          {repeat ? (
            <SubFields name={note} onName={setNote} icon={icon} onIcon={setIcon} varies={varies} onVaries={setVaries} />
          ) : (
            <Field label="Note (optional)">{(id) => <TextInput id={id} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'expense' ? 'Lunch with team' : 'Salary December'} />}</Field>
          )}
        </Card>
      </fieldset>
      {t ? <p className="text-center text-xs text-muted">Added by {nameOf(l, t.created_by)}</p> : null}
      {t && !readOnly ? (
        <PillButton type="button" variant="secondary" className="text-danger-strong" disabled={busy}
          onClick={() => void run(async () => {
            await setTransactionDeleted(t, true)
            goBack()
            // FR-4.5: a 5-second Undo brings the record back
            toast(`${t.type === 'topup' ? 'Top-up' : 'Expense'} deleted`, { action: { label: 'Undo', run: () => setTransactionDeleted(t, false) } })
          })}>Delete</PillButton>
      ) : null}
      {readOnly ? null : <SaveBar error={error}>
        <PillButton type="submit" block disabled={busy}>{busy ? 'Saving…' : t ? 'Save changes' : repeat ? 'Add subscription' : kind === 'expense' ? 'Add expense' : 'Add top-up'}</PillButton>
      </SaveBar>}
    </form>
  )
}

/** A deleted record can be brought back right after deleting it (FR-4.5 undo). */
function DeletedOrMissing({ id, l }: { id: string; l: Ledger }) {
  const navigate = useNavigate()
  const [row, setRow] = useState<Transaction | null>(null)
  const { busy, error, run } = useAction()
  useEffect(() => { void db.transactions.get(id).then((r) => setRow((r as unknown as Transaction) ?? null)) }, [id])
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Record" />
      <p className="text-muted">{row?.deleted_at ? 'This record was deleted.' : 'This record is not available.'}</p>
      <ErrorText>{error}</ErrorText>
      {row?.deleted_at && mayEdit(l, row) ? (
        <PillButton disabled={busy} onClick={() => void run(async () => { await setTransactionDeleted(row, false); navigate(`/tx/${id}`, { replace: true }) })}>Restore it</PillButton>
      ) : null}
    </div>
  )
}
