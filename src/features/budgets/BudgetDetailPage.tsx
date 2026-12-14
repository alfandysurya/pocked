import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillLink } from '../../ui/forms'
import { PageHeader } from '../../ui/forms'
import { formatIdr } from '../../domain/money'
import { summariseOffset } from '../../domain/summary'
import { today } from '../../data/session'
import { can, isOwner, useLedger } from '../../data/hooks'
import { Breakdown, PeriodChip, SharedBadge, TxItem, formatDay } from './parts'

export default function BudgetDetailPage() {
  const { id = '' } = useParams()
  const l = useLedger()
  const [offset, setOffset] = useState(0)
  if (!l) return <p className="text-muted">Loading…</p>
  const b = l.byId.get(id)
  if (!b) return <><PageHeader title="Budget" /><p className="mt-4 text-muted">This budget is not available. It may have been removed, or you are no longer a member.</p></>
  const input = l.inputs.get(b.id)
  const s = input ? summariseOffset(input, today(), offset) : null
  const txs = s ? l.transactions
    .filter((t) => t.budget_id === b.id && t.date >= s.period.start && t.date <= s.period.end)
    .sort((x, y) => y.date.localeCompare(x.date) || (y.created_at ?? '').localeCompare(x.created_at ?? '')) : []
  const entries = (input?.carries ?? [])
    .filter((c) => !c.deleted_at && c.budget_id === b.id)
    .sort((x, y) => y.period_start.localeCompare(x.period_start)).slice(0, 6)
  const firstOffset = s && s.period.start <= b.first_period_start

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={b.name} action={<SharedBadge l={l} budgetId={b.id} />} />
      {b.archived_at ? <p className="rounded-input bg-track p-3 text-sm">This budget is archived. Its records are read-only.</p> : null}

      {s ? (
        <Card className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Previous period" disabled={Boolean(firstOffset)} onClick={() => setOffset(offset - 1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-track disabled:opacity-30">‹</button>
            <PeriodChip start={s.period.start} end={s.period.end} note={offset === 0 ? 'now' : undefined} />
            <button type="button" aria-label="Next period" disabled={offset >= 0} onClick={() => setOffset(offset + 1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-track disabled:opacity-30">›</button>
          </div>
          <Breakdown s={s} />
        </Card>
      ) : <p className="text-muted">Loading periods…</p>}

      {!b.archived_at ? (
        <div className="flex flex-wrap gap-2">
          {can(l, b.id, 'add_expense') ? <PillLink to={`/tx/new?type=expense&budget=${b.id}`} variant="primary">Add expense</PillLink> : null}
          {can(l, b.id, 'add_topup') ? <PillLink to={`/tx/new?type=topup&budget=${b.id}`}>Add top-up</PillLink> : null}
          {can(l, b.id, 'settings') ? <PillLink to={`/budgets/${b.id}/edit`}>Edit</PillLink> : null}
          <PillLink to={`/budgets/${b.id}/members`}>Members</PillLink>
        </div>
      ) : null}

      <Card>
        <h2 className="font-semibold">Records this period</h2>
        {txs.length ? (
          <ul className="mt-1 divide-y divide-border">{txs.map((t) => <li key={t.id}><TxItem l={l} t={t} showBudget={false} /></li>)}</ul>
        ) : <p className="mt-2 text-sm text-muted">Nothing logged in this period.</p>}
      </Card>

      {entries.length ? (
        <Card>
          <h2 className="font-semibold">Period ends</h2>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {entries.map((c) => (
              <li key={c.period_start} className="flex justify-between gap-3">
                <span className="text-muted">
                  {formatDay(c.period_start)}: {c.kind === 'carry' ? 'carried over' : c.kind === 'move' ? `moved to ${l.byId.get(c.to_budget_id ?? '')?.name ?? 'another budget'}` : 'closed'}
                </span>
                <span className="amount font-medium">{formatIdr(c.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {isOwner(l, b.id) && b.archived_at ? <PillLink to="/budgets/archived">Restore from archived budgets</PillLink> : null}
    </div>
  )
}
