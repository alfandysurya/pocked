import { isGoal } from '../goals/GoalParts'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, ChipPicker, ErrorText, Field, PageHeader, TextInput, useAction } from '../../ui/forms'
import { parseIdr } from '../../domain/money'
import { today } from '../../data/session'
import { can, categoriesOf, nameOf, useLedger, type Ledger } from '../../data/hooks'
import { db } from '../../data/db'
import type { Transaction } from '../../data/types'
import { addTransaction, setTransactionDeleted, updateTransaction, type TxDraft } from './actions'
import { toast } from '../../ui/Toast'
import { categoryColor } from '../budgets/parts'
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
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [kind, setKind] = useState<Kind>(t ? (t.type as Kind) : params.get('type') === 'topup' ? 'topup' : 'expense')
  // "Save" in the + menu opens a top-up limited to goals
  const onlyGoals = !t && params.get('goals') === '1'
  const usable = (k: Kind) => l.budgets.filter((b) => !b.archived_at && (!onlyGoals || k !== 'topup' || isGoal(b))
    && (can(l, b.id, perm(k)) || (t && t.budget_id === b.id && mayEdit(l, t))))
  const budgets = usable(kind)
  const [lastBudget] = useState(() => localStorage.getItem('pocked:lastBudget'))
  const [pickedBudget, setBudgetId] = useState<string | null>(t?.budget_id ?? params.get('budget') ?? lastBudget)
  // The pick only counts while it is a budget this type may use; otherwise fall back to the first
  const budgetId = budgets.some((b) => b.id === pickedBudget) ? pickedBudget : budgets[0]?.id ?? null
  const owner = l.byId.get(budgetId ?? '')?.owner_id ?? ''
  const cats = categoriesOf(l, owner, kind)
  const [pickedCategory, setCategoryId] = useState<string | null>(t?.category_id ?? null)
  // Valid for the budget owner's list of this type; an archived category stays on its old record
  const keepsOld = t !== undefined && pickedCategory === t.category_id && t.budget_id === budgetId && t.type === kind
  const categoryId = pickedCategory && (cats.some((c) => c.id === pickedCategory) || keepsOld) ? pickedCategory : null
  const [amount, setAmount] = useState(t ? String(t.amount) : '')
  const [date, setDate] = useState(t?.date ?? today())
  const [note, setNote] = useState(t?.note ?? '')
  const { busy, error, setError, run } = useAction()
  const readOnly = t ? !mayEdit(l, t) : false

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = parseIdr(amount)
    if (!parsed) return setError('Enter an amount above zero.')
    if (!budgetId) return setError('Pick a budget.')
    if (!categoryId) return setError('Pick a category.')
    if (!date) return setError('Pick a date.')
    const d: TxDraft = { type: kind, budgetId, categoryId, amount: parsed, date, note }
    void run(async () => {
      if (t) await updateTransaction(t, d)
      else { await addTransaction(d); localStorage.setItem('pocked:lastBudget', budgetId) }
      navigate(-1)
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
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">Budget</p>
            {budgets.length ? (
              <ChipPicker label="Budget" value={budgetId} onChange={setBudgetId} options={budgets.map((b) => ({ value: b.id, label: b.name }))} />
            ) : <p className="text-sm text-muted">You cannot add {kind === 'expense' ? 'expenses' : 'top-ups'} to any budget.</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">{kind === 'expense' ? 'Expense category' : 'Top-up category'}</p>
            {cats.length ? (
              <ChipPicker label="Category" value={categoryId} onChange={setCategoryId}
                options={[...cats.map((c) => ({ value: c.id, label: c.name, color: categoryColor(l, c), icon: c.icon })),
                  ...(t && categoryId && !cats.some((c) => c.id === categoryId) ? [{ value: categoryId, label: `${l.categories.find((c) => c.id === categoryId)?.name ?? 'Category'} (removed)` }] : [])]} />
            ) : <p className="text-sm text-muted">This list is empty.</p>}
            {owner === l.me ? <Link to={`/settings/categories/${kind}`} className="text-xs font-medium underline">Edit categories</Link> : null}
          </div>
        </Card>
        <Card className="flex flex-col gap-4">
          <Field label="Date">{(id) => <TextInput id={id} type="date" required value={date} max="2999-12-31" onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Note (optional)">{(id) => <TextInput id={id} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'expense' ? 'Lunch with team' : 'Salary December'} />}</Field>
        </Card>
      </fieldset>
      {t ? <p className="text-center text-xs text-muted">Added by {nameOf(l, t.created_by)}</p> : null}
      <ErrorText>{error}</ErrorText>
      {!readOnly ? <PillButton type="submit" block disabled={busy}>{busy ? 'Saving…' : t ? 'Save changes' : kind === 'expense' ? 'Add expense' : 'Add top-up'}</PillButton> : null}
      {t && !readOnly ? (
        <PillButton type="button" variant="secondary" className="text-danger-strong" disabled={busy}
          onClick={() => void run(async () => {
            await setTransactionDeleted(t, true)
            navigate(-1)
            // FR-4.5: a 5-second Undo brings the record back
            toast(`${t.type === 'topup' ? 'Top-up' : 'Expense'} deleted`, { action: { label: 'Undo', run: () => setTransactionDeleted(t, false) } })
          })}>Delete</PillButton>
      ) : null}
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
