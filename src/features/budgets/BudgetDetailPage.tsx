import { ActionTiles, TILE_ICONS } from '../../ui/ActionTiles'
import { GoalHero, isGoal } from '../goals/GoalParts'
import { useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillLink } from '../../ui/forms'
import { PageHeader } from '../../ui/forms'
import { summariseOffset } from '../../domain/summary'
import { useRemembered } from '../../app/navMemory'
import { today } from '../../data/session'
import { can, isOwner, useLedger } from '../../data/hooks'
import { Breakdown, PeriodChip, SharedBadge, TxItem } from './parts'
import { PeriodEnds } from './PeriodEnds'
import { BudgetIcon } from '../../ui/palette'

export default function BudgetDetailPage() {
  const { id = '' } = useParams()
  const l = useLedger()
  const [offset, setOffset] = useRemembered('offset', 0)
  if (!l) return <p className="text-muted">Loading…</p>
  const b = l.byId.get(id)
  if (!b) return <><PageHeader title="Budget" /><p className="mt-4 text-muted">This budget is not available. It may have been removed, or you are no longer a member.</p></>
  const input = l.inputs.get(b.id)
  const s = input ? summariseOffset(input, today(), offset) : null
  const txs = s ? l.transactions
    .filter((t) => t.budget_id === b.id && t.date >= s.period.start && t.date <= s.period.end)
    .sort((x, y) => y.date.localeCompare(x.date) || (y.created_at ?? '').localeCompare(x.created_at ?? '')) : []
  const firstOffset = s && s.period.start <= b.first_period_start

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={b.name} action={<span className="flex items-center gap-2"><BudgetIcon icon={b.icon} color={b.color} name={b.name} index={l.budgets.indexOf(b)} /><SharedBadge l={l} budgetId={b.id} /></span>} />
      {b.archived_at ? <p className="rounded-input bg-track p-3 text-sm">This budget is archived. Its records are read-only.</p> : null}

      {isGoal(b) && offset === 0 ? <GoalHero l={l} b={b} s={s} /> : null}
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
        <ActionTiles tiles={isGoal(b) ? [
          ...(can(l, b.id, 'add_topup') ? [{ to: `/tx/new?type=topup&budget=${b.id}`, label: 'Save', icon: TILE_ICONS.save, tone: 'yellow' as const }] : []),
          ...(can(l, b.id, 'add_expense') ? [{ to: `/tx/new?type=expense&budget=${b.id}`, label: 'Spend', icon: TILE_ICONS.expense, tone: 'danger' as const }] : []),
          ...(can(l, b.id, 'move_money') ? [{ to: `/tx/new?type=move&budget=${b.id}`, label: 'Move', icon: TILE_ICONS.move }] : []),
          ...(can(l, b.id, 'settings') ? [{ to: `/budgets/${b.id}/edit`, label: 'Edit', icon: TILE_ICONS.edit }] : []),
          { to: `/budgets/${b.id}/members`, label: 'Members', icon: TILE_ICONS.members },
        ] : [
          ...(can(l, b.id, 'add_expense') ? [{ to: `/tx/new?type=expense&budget=${b.id}`, label: 'Expense', icon: TILE_ICONS.expense, tone: 'danger' as const }] : []),
          ...(can(l, b.id, 'add_topup') ? [{ to: `/tx/new?type=topup&budget=${b.id}`, label: 'Top-up', icon: TILE_ICONS.topup, tone: 'lime' as const }] : []),
          ...(can(l, b.id, 'move_money') ? [{ to: `/tx/new?type=move&budget=${b.id}`, label: 'Move', icon: TILE_ICONS.move }] : []),
          ...(can(l, b.id, 'settings') ? [{ to: `/budgets/${b.id}/edit`, label: 'Edit', icon: TILE_ICONS.edit }] : []),
          { to: `/budgets/${b.id}/members`, label: 'Members', icon: TILE_ICONS.members },
        ]} />
      ) : null}

      <Card>
        <h2 className="font-semibold">Records this period</h2>
        {txs.length ? (
          <ul className="mt-1 divide-y divide-border">{txs.map((t) => <li key={t.id}><TxItem l={l} t={t} showBudget={false} /></li>)}</ul>
        ) : <p className="mt-2 text-sm text-muted">Nothing logged in this period.</p>}
      </Card>

      <PeriodEnds l={l} b={b} />
      {isOwner(l, b.id) && b.archived_at ? <PillLink to="/budgets/archived">Restore from archived budgets</PillLink> : null}
    </div>
  )
}
