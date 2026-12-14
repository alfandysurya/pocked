import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { ProgressBar } from '../../ui/ProgressBar'
import { formatIdr } from '../../domain/money'
import { formatRange } from '../../domain/dates'
import { achievedPct, type PeriodSummary } from '../../domain/summary'
import { membersOf, nameOf, type Ledger } from '../../data/hooks'
import type { Budget, Transaction } from '../../data/types'

export function PeriodChip({ start, end, note }: { start: string; end: string; note?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-border px-3 py-1 text-xs font-medium">
      {formatRange(start, end)}{note ? <span className="ml-1 text-muted">· {note}</span> : null}
    </span>
  )
}

export function SharedBadge({ l, budgetId }: { l: Ledger; budgetId: string }) {
  const n = membersOf(l, budgetId).length
  return n > 1
    ? <span className="rounded-full bg-yellow/60 px-2 py-0.5 text-xs font-medium">Shared · {n}</span>
    : <span className="rounded-full bg-track px-2 py-0.5 text-xs font-medium text-muted">Private</span>
}

/** Icon-free card: name, sharing, "Rp 750.000 left of Rp 1.000.000", bar of what is spent. */
export function BudgetCard({ l, b, s }: { l: Ledger; b: Budget; s: PeriodSummary | null }) {
  const category = l.categories.find((c) => c.id === b.category_id)?.name
  // "+% achieved" is for move targets that keep filling past their amount (FR-2.8)
  const isTarget = l.budgets.some((x) => x.move_to_budget_id === b.id && !x.archived_at)
  const pct = s && isTarget ? achievedPct(s.remainder, s.amount) : null
  return (
    <Link to={`/budgets/${b.id}`} className="block rounded-card focus-visible:outline-offset-4">
      <Card className="flex flex-col gap-3 transition hover:border-text/30">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{b.name}</p>
            <p className="text-xs text-muted">{category ?? 'Budget'}{b.archived_at ? ' · archived' : ''}</p>
          </div>
          <SharedBadge l={l} budgetId={b.id} />
        </div>
        {s ? (
          <>
            <p className="amount">
              <span className={`text-xl font-semibold ${s.remainder < 0 ? 'text-danger-strong' : ''}`}>{formatIdr(s.remainder)}</span>
              <span className="text-sm text-muted"> left of {formatIdr(s.available)}</span>
            </p>
            <ProgressBar value={s.spent + s.transfersOut} max={Math.max(s.available, 0)} label={`${b.name}: ${formatIdr(s.spent)} spent of ${formatIdr(s.available)}`} />
            <div className="flex justify-between text-xs text-muted">
              <span>{formatIdr(s.spent)} spent</span>
              {pct !== null ? <span className="font-semibold text-lime-strong">+{pct}% achieved</span> : <span>{formatRange(s.period.start, s.period.end)}</span>}
            </div>
          </>
        ) : <p className="text-sm text-muted">Loading periods…</p>}
      </Card>
    </Link>
  )
}

/** One line per figure that makes up the remainder. */
export function Breakdown({ s }: { s: PeriodSummary }) {
  const rows: [string, number, string?][] = [
    ['Amount this period', s.amount],
    [s.provisional ? 'Carried over (estimate until the period closes)' : 'Carried over', s.carriedIn],
    ['Top-ups', s.topups],
    ...(s.transfersIn ? [['Moved in', s.transfersIn] as [string, number]] : []),
    ['Spent', -s.spent],
    ...(s.transfersOut ? [['Moved out', -s.transfersOut] as [string, number]] : []),
  ]
  return (
    <dl className="flex flex-col gap-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3">
          <dt className={k.startsWith('Carried') && s.provisional ? 'text-muted italic' : 'text-muted'}>{k}</dt>
          <dd className="amount font-medium">{v > 0 && !k.startsWith('Amount') ? '+' : ''}{formatIdr(v)}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-3 border-t border-border pt-3 text-base">
        <dt className="font-semibold">Remaining</dt>
        <dd className={`amount font-semibold ${s.remainder < 0 ? 'text-danger-strong' : ''}`}>{formatIdr(s.remainder)}</dd>
      </div>
    </dl>
  )
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const formatDay = (d: string) => dayFmt.format(new Date(d + 'T00:00:00Z'))

/** Category, note, budget, who, date, signed amount. */
export function TxItem({ l, t, showBudget = true }: { l: Ledger; t: Transaction; showBudget?: boolean }) {
  const cat = l.categories.find((c) => c.id === t.category_id)
  const label = t.type === 'transfer_in' ? 'Moved in' : t.type === 'transfer_out' ? 'Moved out' : cat ? `${cat.name}${cat.archived_at ? ' (removed)' : ''}` : 'Uncategorised'
  const plus = t.type === 'topup' || t.type === 'transfer_in'
  const budget = l.byId.get(t.budget_id)?.name
  const meta = [showBudget ? budget : null, nameOf(l, t.created_by), formatDay(t.date)].filter(Boolean).join(' · ')
  const body = (
    <div className="flex items-center gap-3 py-3">
      <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold ${plus ? 'bg-lime/40' : 'bg-track'}`}>
        {label.slice(0, 1)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{t.note || label}</p>
        <p className="truncate text-xs text-muted">{t.note ? `${label} · ` : ''}{meta}</p>
      </div>
      <p className={`amount shrink-0 font-semibold ${plus ? 'text-lime-strong' : ''}`}>{plus ? '+' : '−'}{formatIdr(t.amount)}</p>
    </div>
  )
  return t.type.startsWith('transfer') ? body : <Link to={`/tx/${t.id}`} className="block rounded-input hover:bg-canvas">{body}</Link>
}
