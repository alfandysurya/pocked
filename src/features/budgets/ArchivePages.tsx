import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, PageHeader, Select, useAction } from '../../ui/forms'
import { formatIdr } from '../../domain/money'
import { summarise } from '../../domain/summary'
import { today } from '../../data/session'
import { isOwner, useLedger } from '../../data/hooks'
import { archiveBudget, deleteBudget, restoreBudget } from './actions'
import { Sheet } from '../../ui/Sheet'
import { isGoal } from '../goals/GoalParts'
import type { Ledger } from '../../data/hooks'
import type { Budget } from '../../data/types'
import { OFFLINE_REASON, useOnline } from '../../ui/useOnline'

/** Asks before deleting a budget or goal for good, and says what goes with it. */
function DeleteSheet({ l, b, onClose, onDone }: { l: Ledger; b: Budget; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction()
  const online = useOnline()
  const kind = isGoal(b) ? 'goal' : 'budget'
  const records = l.transactions.filter((t) => t.budget_id === b.id).length
  const shared = l.members.some((m) => m.budget_id === b.id && m.role === 'member' && !m.removed_at)
  return (
    <Sheet title={`Delete ${b.name}?`} onClose={onClose}>
      <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 text-sm">
        <p>The {kind} disappears{shared ? ' for everyone it is shared with' : ''}{records ? `, and its ${records} record${records === 1 ? '' : 's'} leave your history and reports` : ''}.</p>
        <p className="font-medium text-danger-strong">This can't be undone.</p>
        {records ? <p className="text-muted">To keep the records, archive it instead.</p> : null}
      </div>
      <ErrorText>{error}</ErrorText>
      {!online ? <p className="text-center text-sm text-muted">{OFFLINE_REASON}</p> : null}
      <PillButton block variant="danger" disabled={busy || !online} onClick={() => void run(async () => { await deleteBudget(b.id); onDone() })}>
        {busy ? 'Deleting…' : `Delete ${kind}`}
      </PillButton>
      <PillButton block variant="secondary" disabled={busy} onClick={onClose}>Cancel</PillButton>
    </Sheet>
  )
}

/** Archive (FR-2.12: records stay, read-only; the remainder moves or closes) or delete for good. */
export function ArchiveBudgetPage() {
  const { id = '' } = useParams()
  const l = useLedger()
  const navigate = useNavigate()
  const [to, setTo] = useState('')
  const [confirm, setConfirm] = useState(false)
  const { busy, error, run } = useAction()
  const online = useOnline()
  if (!l) return <p className="text-muted">Loading…</p>
  const b = l.byId.get(id)
  if (!b || !isOwner(l, b.id) || b.archived_at) return <><PageHeader title="Archive" /><p className="mt-4 text-muted">Only the owner can archive or delete an active budget.</p></>
  const kind = isGoal(b) ? 'goal' : 'budget'
  const input = l.inputs.get(b.id)
  const left = input ? summarise(input, today()).remainder : 0
  const targets = l.budgets.filter((x) => x.owner_id === l.me && x.id !== b.id && !x.archived_at)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={`Archive or delete ${b.name}`} />
      <h2 className="px-1 font-semibold">Archive</h2>
      <Card className="flex flex-col gap-3 text-sm">
        <p>Archiving hides the {kind} from Home. Every expense and top-up stays in your history and reports, read-only, and you can restore it later.</p>
        <p>It has <b className="amount">{formatIdr(left)}</b> left this period.</p>
        {left > 0 ? (
          <Field label="What happens to what is left" hint="Closing it simply ends the budget with that amount unspent.">
            {(fid) => (
              <Select id={fid} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">Close it</option>
                {targets.map((t) => <option key={t.id} value={t.id}>Move it to {t.name}</option>)}
              </Select>
            )}
          </Field>
        ) : null}
        {l.budgets.some((x) => x.move_to_budget_id === b.id && !x.archived_at)
          ? <p className="text-muted">Budgets that move their remainder here will switch to carrying it over.</p> : null}
        <ErrorText>{error}</ErrorText>
        <PillButton block className="mt-1" disabled={busy || !online}
          onClick={() => void run(async () => { await archiveBudget(b.id, to || null); navigate('/', { replace: true }) })}>
          {busy ? 'Archiving…' : `Archive ${kind}`}
        </PillButton>
      </Card>

      <h2 className="mt-2 px-1 font-semibold">Delete</h2>
      <Card className="flex flex-col gap-3 text-sm">
        <p>Deleting removes the {kind} and its records for good, for everyone. Use it for one you made by mistake or no longer need at all.</p>
        <PillButton block variant="danger" className="mt-1" disabled={busy || !online} onClick={() => setConfirm(true)}>Delete {kind}</PillButton>
      </Card>
      {!online ? <p className="text-center text-sm text-muted">{OFFLINE_REASON}</p> : null}
      {confirm ? <DeleteSheet l={l} b={b} onClose={() => setConfirm(false)} onDone={() => navigate('/', { replace: true })} /> : null}
    </div>
  )
}

export function ArchivedBudgetsPage() {
  const l = useLedger()
  const [del, setDel] = useState<Budget | null>(null)
  const { busy, error, run } = useAction()
  const online = useOnline()
  if (!l) return <p className="text-muted">Loading…</p>
  const archived = l.budgets.filter((b) => b.archived_at)
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Archived budgets" />
      {archived.length === 0 ? <p className="text-muted">Nothing archived.</p> : null}
      {archived.length > 0 && !online ? <p className="text-sm text-muted">Restoring a budget needs a connection. You are offline.</p> : null}
      {archived.map((b) => (
        <Card key={b.id} className="flex items-center justify-between gap-3">
          <Link to={`/budgets/${b.id}`} className="font-medium underline">{b.name}</Link>
          {isOwner(l, b.id) ? (
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" disabled={busy || !online} onClick={() => setDel(b)} className="min-h-11 rounded-full px-3 text-sm font-medium text-danger-strong">Delete</button>
              <PillButton variant="secondary" disabled={busy || !online} onClick={() => void run(() => restoreBudget(b.id).then(() => undefined))}>Restore</PillButton>
            </div>
          ) : null}
        </Card>
      ))}
      <ErrorText>{error}</ErrorText>
      {del ? <DeleteSheet l={l} b={del} onClose={() => setDel(null)} onDone={() => setDel(null)} /> : null}
    </div>
  )
}
