import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, PageHeader, Select, useAction } from '../../ui/forms'
import { formatIdr } from '../../domain/money'
import { summarise } from '../../domain/summary'
import { today } from '../../data/session'
import { isOwner, useLedger } from '../../data/hooks'
import { archiveBudget, restoreBudget } from './actions'
import { OFFLINE_REASON, useOnline } from '../../ui/useOnline'

/** Archive instead of delete (FR-2.12): records stay, read-only; the remainder moves or closes. */
export function ArchiveBudgetPage() {
  const { id = '' } = useParams()
  const l = useLedger()
  const navigate = useNavigate()
  const [to, setTo] = useState('')
  const { busy, error, run } = useAction()
  const online = useOnline()
  if (!l) return <p className="text-muted">Loading…</p>
  const b = l.byId.get(id)
  if (!b || !isOwner(l, b.id) || b.archived_at) return <><PageHeader title="Archive" /><p className="mt-4 text-muted">Only the owner can archive an active budget.</p></>
  const input = l.inputs.get(b.id)
  const left = input ? summarise(input, today()).remainder : 0
  const targets = l.budgets.filter((x) => x.owner_id === l.me && x.id !== b.id && !x.archived_at)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={`Archive ${b.name}`} />
      <Card className="flex flex-col gap-3 text-sm">
        <p>Archiving hides the budget from Home. Every expense and top-up stays in your history and reports, read-only, and you can restore it later.</p>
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
      </Card>
      <ErrorText>{error}</ErrorText>
      {!online ? <p className="text-center text-sm text-muted">{OFFLINE_REASON}</p> : null}
      <PillButton block disabled={busy || !online} className="bg-danger-strong hover:bg-danger"
        onClick={() => void run(async () => { await archiveBudget(b.id, to || null); navigate('/', { replace: true }) })}>
        {busy ? 'Archiving…' : 'Archive budget'}
      </PillButton>
    </div>
  )
}

export function ArchivedBudgetsPage() {
  const l = useLedger()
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
            <PillButton variant="secondary" disabled={busy || !online} onClick={() => void run(() => restoreBudget(b.id).then(() => undefined))}>Restore</PillButton>
          ) : null}
        </Card>
      ))}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
