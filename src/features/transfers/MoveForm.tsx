import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, ChipPicker, ErrorText, Field, PageHeader, SaveBar, Segmented, TextInput, useAction } from '../../ui/forms'
import { colorCss } from '../../ui/palette'
import { formatIdr, parseIdr } from '../../domain/money'
import { summarise } from '../../domain/summary'
import { useGoBack } from '../../app/navMemory'
import { today } from '../../data/session'
import { can, nameOf, type Ledger } from '../../data/hooks'
import { newId, stamp } from '../../data/sync'
import type { Transaction } from '../../data/types'
import { toast } from '../../ui/Toast'
import { formatDay } from '../budgets/parts'
import { pushTransfer } from './actions'
import { buildTransferPair, deletedPair, pairOf, transferProblem } from './rows'

type AddKind = 'expense' | 'topup' | 'move'

/** Expense / Top-up / Move switch at the top of the add sheet. */
export function TypeSwitch({ value, onChange }: { value: AddKind; onChange: (k: AddKind) => void }) {
  return <Segmented label="Type" value={value} onChange={onChange}
    options={[{ value: 'expense', label: 'Expense' }, { value: 'topup', label: 'Top-up' }, { value: 'move', label: 'Move' }]} />
}

/** Move money between two active budgets (FR-2.11): move_money on the source, add_topup on the target. */
export function MoveForm({ l }: { l: Ledger }) {
  const navigate = useNavigate()
  const goBack = useGoBack()
  const [params] = useSearchParams()
  const active = l.budgets.filter((b) => !b.archived_at)
  const sources = active.filter((b) => can(l, b.id, 'move_money'))
  const [pickedFrom, setFrom] = useState<string | null>(params.get('budget'))
  const fromId = sources.some((b) => b.id === pickedFrom) ? pickedFrom : sources[0]?.id ?? null
  const targets = active.filter((b) => b.id !== fromId && can(l, b.id, 'add_topup'))
  const [pickedTo, setTo] = useState<string | null>(null)
  const toId = targets.some((b) => b.id === pickedTo) ? pickedTo : null
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const { busy, error, setError, run } = useAction()
  const fromInput = fromId ? l.inputs.get(fromId) : undefined
  const left = fromInput ? summarise(fromInput, date || today()).remainder : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = parseIdr(amount) ?? 0
    const d = { fromId: fromId ?? '', toId: toId ?? '', amount: parsed, date, note }
    const problem = transferProblem(d)
    if (problem) return setError(problem)
    if (!l.me) return setError('Sign in first.')
    const me = l.me
    void run(async () => {
      const [out, inn] = buildTransferPair(d, me, { out: newId(), in: newId(), transfer: newId() }, stamp())
      await pushTransfer(out, inn)
      goBack()
      toast(`${formatIdr(parsed)} moved to ${l.byId.get(inn.budget_id)?.name ?? 'the budget'}`, {
        action: { label: 'Undo', run: () => { const [o, i] = deletedPair([out, inn], new Date().toISOString(), stamp()); return pushTransfer(o, i) } },
      })
    })
  }
  const option = (b: (typeof active)[number]) => ({ value: b.id, label: b.name, color: colorCss(b.color, l.budgets.indexOf(b)) })

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <PageHeader title="Move money" />
      <TypeSwitch value="move" onChange={(k) => { if (k !== 'move') navigate(`/tx/new?type=${k}${fromId ? `&budget=${fromId}` : ''}`, { replace: true }) }} />
      {sources.length === 0 ? (
        <Card className="flex flex-col gap-2">
          <p className="font-medium">You cannot move money out of any budget</p>
          <p className="text-sm text-muted">Moving money needs the “Move money out” privilege on the budget it leaves. Budgets you own always allow it.</p>
          <Link to="/budgets/new" className="text-sm font-medium underline">New budget</Link>
        </Card>
      ) : (
        <fieldset disabled={busy} className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4">
            <Field label="Amount">{(id) => <AmountInput id={id} value={amount} onChange={setAmount} autoFocus />}</Field>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">From</p>
              <ChipPicker label="From" value={fromId} onChange={setFrom} options={sources.map(option)} />
              {left !== null ? <p className="amount text-xs text-muted">{formatIdr(left)} left in this period</p> : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-medium">To</p>
              {targets.length ? <ChipPicker label="To" value={toId} onChange={setTo} options={targets.map(option)} />
                : <p className="text-sm text-muted">No other budget you can top up.</p>}
            </div>
          </Card>
          <Card className="flex flex-col gap-4">
            <Field label="Date">{(id) => <TextInput id={id} type="date" required value={date} max="2999-12-31" onChange={(e) => setDate(e.target.value)} />}</Field>
            <Field label="Note (optional)">{(id) => <TextInput id={id} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Leftover groceries to savings" />}</Field>
          </Card>
          <SaveBar error={error}>
            <PillButton type="submit" block disabled={busy}>{busy ? 'Moving…' : 'Move money'}</PillButton>
          </SaveBar>
        </fieldset>
      )}
    </form>
  )
}

/** Whether the user may change this half: their own with the type's privilege, or edit_others. */
function mayEditHalf(l: Ledger, t: Transaction) {
  const perm = t.type === 'transfer_out' ? 'move_money' : 'add_topup'
  return (t.created_by === l.me && can(l, t.budget_id, perm)) || can(l, t.budget_id, 'edit_others')
}

/** One transfer, read-only, with "Delete move" that removes both halves together. */
export function TransferView({ l, t }: { l: Ledger; t: Transaction }) {
  const goBack = useGoBack()
  const [confirm, setConfirm] = useState(false)
  const { busy, error, run } = useAction()
  const pair = pairOf(l.transactions, t)
  const name = (id: string | undefined) => (id ? l.byId.get(id)?.name : undefined) ?? 'A budget you cannot see'
  const deletable = pair !== null && pair.every((x) => mayEditHalf(l, x))
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Money moved" />
      <Card className="flex flex-col gap-3">
        <p className="amount text-3xl font-semibold">{formatIdr(t.amount)}</p>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-muted">From</dt><dd className="font-medium">{pair ? name(pair[0].budget_id) : t.type === 'transfer_out' ? name(t.budget_id) : name(undefined)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted">To</dt><dd className="font-medium">{pair ? name(pair[1].budget_id) : t.type === 'transfer_in' ? name(t.budget_id) : name(undefined)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted">Date</dt><dd className="font-medium">{formatDay(t.date)}</dd></div>
          {t.note ? <div className="flex justify-between gap-3"><dt className="text-muted">Note</dt><dd className="font-medium">{t.note}</dd></div> : null}
          <div className="flex justify-between gap-3"><dt className="text-muted">Moved by</dt><dd className="font-medium">{nameOf(l, t.created_by)}</dd></div>
        </dl>
      </Card>
      <ErrorText>{error}</ErrorText>
      {deletable && pair ? (
        <PillButton variant="secondary" className="text-danger-strong" disabled={busy}
          onClick={() => {
            if (!confirm) return setConfirm(true)
            void run(async () => {
              const [out, inn] = deletedPair(pair, new Date().toISOString(), stamp())
              await pushTransfer(out, inn)
              goBack()
            })
          }}>
          {busy ? 'Deleting…' : confirm ? 'Tap again to delete from both budgets' : 'Delete move'}
        </PillButton>
      ) : <p className="text-center text-xs text-muted">Only the person who moved it, or someone who may edit everyone’s records in both budgets, can delete it.</p>}
    </div>
  )
}
