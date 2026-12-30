// /conflicts: changes the server refused, each with a plain reason and what the person can do
// (TSD "Conflict cases", FR-2.17).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ChipPicker, ErrorText, PageHeader, useAction } from '../../ui/forms'
import { OFFLINE_REASON, useOnline } from '../../ui/useOnline'
import { formatIdr } from '../../domain/money'
import { can, categoriesOf, useLedger, type Ledger } from '../../data/hooks'
import type { Conflict } from '../../data/db'
import type { Transaction } from '../../data/types'
import { useConflicts } from './SyncParts'
import { discardConflict, discardHeldBudget, placeElsewhere, retry } from './actions'

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const TABLE_LABEL: Record<string, string> = {
  budgets: 'budget', budget_paydays: 'payday', budget_amounts: 'budget amount', categories: 'category',
  profiles: 'profile', notices: 'notice', incomes: 'income', transactions: 'record', transfer_pair: 'transfer',
}

function describe(l: Ledger, c: Conflict): string {
  if (c.table === 'transactions') {
    const t = c.row as unknown as Transaction
    const cat = l.categories.find((x) => x.id === t.category_id)?.name
    const what = t.type === 'topup' ? 'Top-up' : 'Expense'
    return `${what} ${formatIdr(t.amount)} · ${t.note || cat || 'No note'} · ${dayFmt.format(new Date(t.date + 'T00:00:00Z'))}`
  }
  if (c.table === 'transfer_pair' && c.rows?.[0]) return `Move of ${formatIdr(Number(c.rows[0].amount))}`
  if (c.table === 'budgets') return `Budget ${String(c.row.name ?? '')}`
  if (c.table === 'subscriptions') return `Subscription ${String(c.row.name ?? '')}`
  return `A change to a ${TABLE_LABEL[c.table] ?? 'record'}`
}

function title(c: Conflict): string {
  const name = c.budget_name ?? 'a budget'
  if (c.reason === 'archived') return `${c.budget_name ?? 'The budget'} was archived`
  if (c.reason === 'removed') return `You were removed from ${name}`
  return 'Could not be saved'
}

export default function ConflictsPage() {
  const l = useLedger()
  const cs = useConflicts()
  if (!l || !cs) return <p className="text-muted">Loading…</p>
  const held = cs.filter((c) => c.reason === 'budget_cap')
  const heldIds = [...new Set(held.map((c) => c.budget_id ?? ''))].filter(Boolean)
  const rest = cs.filter((c) => c.reason !== 'budget_cap')
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Conflicts" />
      {cs.length === 0 ? (
        <Card className="flex flex-col gap-2">
          <p className="font-medium">Nothing to sort out</p>
          <p className="text-sm text-muted">Every change on this device reached the server.</p>
          <Link to="/" className="text-sm font-medium underline">Back to Home</Link>
        </Card>
      ) : <p className="text-sm text-muted">These changes were made while offline and the server could not accept them. Decide what happens to each one.</p>}
      {heldIds.map((id) => <HeldBudget key={id} budgetId={id} items={held.filter((c) => c.budget_id === id)} />)}
      {rest.map((c) => <ConflictCard key={c.id} l={l} c={c} />)}
    </div>
  )
}

/** A budget created offline past the 10-budget cap: kept on the device until one is archived. */
function HeldBudget({ budgetId, items }: { budgetId: string; items: Conflict[] }) {
  const online = useOnline()
  const { busy, error, run } = useAction()
  const [confirm, setConfirm] = useState(false)
  const budget = items.find((c) => c.table === 'budgets')
  const name = String(budget?.row.name ?? items[0]?.budget_name ?? 'This budget')
  const records = items.filter((c) => c.table === 'transactions' || c.table === 'transfer_pair').length
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <p className="font-semibold">{name} · not saved: at limit</p>
        <p className="mt-1 text-sm text-muted">
          You already have 10 active budgets, so the server did not save this one{records ? ` or the ${records} record${records === 1 ? '' : 's'} in it` : ''}.
          Archive a budget you no longer use and it saves on its own. It stays on this device until then.
        </p>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <PillButton disabled={busy || !online} title={online ? undefined : OFFLINE_REASON} onClick={() => void run(() => retry(items))}>Try again</PillButton>
        <PillButton variant="secondary" className="text-danger-strong" disabled={busy}
          onClick={() => (confirm ? void run(() => discardHeldBudget(budgetId)) : setConfirm(true))}>
          {confirm ? `Tap again to discard ${name}` : 'Discard budget'}
        </PillButton>
      </div>
      {!online ? <p className="text-xs text-muted">{OFFLINE_REASON}</p> : null}
    </Card>
  )
}

function ConflictCard({ l, c }: { l: Ledger; c: Conflict }) {
  const { busy, error, run } = useAction()
  const online = useOnline()
  const tx = c.table === 'transactions' ? (c.row as unknown as Transaction) : null
  const movable = tx && (tx.type === 'expense' || tx.type === 'topup') && (c.reason === 'archived' || c.reason === 'removed')
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <p className="font-semibold">{title(c)}</p>
        <p className="amount mt-1 text-sm">{describe(l, c)}</p>
        {c.reason === 'archived' ? <p className="mt-1 text-sm text-muted">This was added while offline, after the budget was archived. Pick another budget for it, or discard it.</p> : null}
        {c.reason === 'removed' ? <p className="mt-1 text-sm text-muted">This was added while offline. Copy it to one of your budgets, or discard it.</p> : null}
        {c.reason === 'rejected' ? <p className="mt-1 text-sm text-muted">{c.detail ?? 'The server refused this change.'}</p> : null}
      </div>
      {movable && tx ? <MoveForm l={l} c={c} tx={tx} /> : null}
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        {c.reason === 'rejected' ? (
          <PillButton variant="secondary" disabled={busy || !online} title={online ? undefined : OFFLINE_REASON} onClick={() => void run(() => retry([c]))}>Try again</PillButton>
        ) : null}
        <PillButton variant="secondary" className="text-danger-strong" disabled={busy} onClick={() => void run(() => discardConflict(c))}>Discard</PillButton>
      </div>
    </Card>
  )
}

function MoveForm({ l, c, tx }: { l: Ledger; c: Conflict; tx: Transaction }) {
  const { busy, error, run } = useAction()
  const kind = tx.type as 'expense' | 'topup'
  const perm = kind === 'expense' ? 'add_expense' : 'add_topup'
  const targets = l.budgets.filter((b) => !b.archived_at && b.id !== c.budget_id && can(l, b.id, perm))
  const [budgetId, setBudgetId] = useState<string | null>(targets[0]?.id ?? null)
  const owner = l.byId.get(budgetId ?? '')?.owner_id ?? ''
  const cats = categoriesOf(l, owner, kind)
  const [picked, setPicked] = useState<string | null>(tx.category_id)
  const categoryId = picked && cats.some((x) => x.id === picked) ? picked : null
  if (!targets.length) return <p className="text-sm text-muted">You have no other budget to put it in. Create one, or discard it.</p>
  const verb = c.reason === 'removed' ? 'Copy to' : 'Move to'
  const target = l.byId.get(budgetId ?? '')
  return (
    <div className="flex flex-col gap-3 rounded-input bg-canvas p-3">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">Budget</p>
        <ChipPicker label="Budget" value={budgetId} onChange={setBudgetId} options={targets.map((b) => ({ value: b.id, label: b.name }))} />
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">{kind === 'expense' ? 'Expense category' : 'Top-up category'}</p>
        {cats.length ? <ChipPicker label="Category" value={categoryId} onChange={setPicked} options={cats.map((x) => ({ value: x.id, label: x.name }))} />
          : <p className="text-sm text-muted">This budget's list is empty.</p>}
      </div>
      <ErrorText>{error}</ErrorText>
      <PillButton disabled={busy || !budgetId || !categoryId}
        onClick={() => void run(() => placeElsewhere(c, budgetId as string, categoryId as string))}>
        {verb} {target?.name ?? 'budget'}
      </PillButton>
    </div>
  )
}
