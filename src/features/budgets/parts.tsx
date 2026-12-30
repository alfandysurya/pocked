import { Avatar } from '../../ui/Avatar'
import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { ProgressBar } from '../../ui/ProgressBar'
import { AnimatedAmount } from '../../ui/AnimatedAmount'
import { formatIdr } from '../../domain/money'
import { formatRange } from '../../domain/dates'
import { achievedPct, type PeriodSummary } from '../../domain/summary'
import { membersOf, nameOf, type Ledger } from '../../data/hooks'
import type { Budget, Category, Transaction } from '../../data/types'
import { BudgetIcon, colorCss, colorKey, textOn } from '../../ui/palette'
import { categoryIcon } from '../../ui/iconCatalog'

export function PeriodChip({ start, end, note }: { start: string; end: string; note?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-border px-3 py-1 text-xs font-medium">
      {formatRange(start, end)}{note ? <span className="ml-1 text-muted">· {note}</span> : null}
    </span>
  )
}


/** "Shared with" avatar row for a shared budget, a lock for a private one (FR-1.7). */
export function SharedBadge({ l, budgetId }: { l: Ledger; budgetId: string }) {
  const members = membersOf(l, budgetId)
  if (members.length <= 1) {
    return (
      <span role="img" aria-label="Private" title="Private" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-track text-muted">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      </span>
    )
  }
  const others = members.filter((m) => m.user_id !== l.me)
  const shown = others.slice(0, 3)
  const label = `Shared with ${others.map((m) => nameOf(l, m.user_id)).join(', ')}`
  return (
    <span role="img" aria-label={label} title={label} className="flex shrink-0 items-center">
      {shown.map((m, i) => (
        <Avatar key={m.user_id} profile={l.profiles.get(m.user_id)} size={32} tint={i} className={`border-2 border-surface ${i ? '-ml-2' : ''}`} />
      ))}
      {others.length > shown.length ? <span aria-hidden className="-ml-2 grid h-8 w-8 place-items-center rounded-full border-2 border-surface bg-track text-[11px] font-semibold">+{others.length - shown.length}</span> : null}
    </span>
  )
}

/** Card: icon, name, sharing, "Rp 750.000 left of Rp 1.000.000", bar of what is spent. */
export function BudgetCard({ l, b, s, index = 0 }: { l: Ledger; b: Budget; s: PeriodSummary | null; index?: number }) {
  const category = l.categories.find((c) => c.id === b.category_id)?.name
  // "+% achieved" is for move targets that keep filling past their amount (FR-2.8)
  const isTarget = l.budgets.some((x) => x.move_to_budget_id === b.id && !x.archived_at)
  const pct = s && isTarget ? achievedPct(s.remainder, s.amount) : null
  return (
    <Link to={`/budgets/${b.id}`} className="block rounded-card focus-visible:outline-offset-4">
      <Card className="pk-lift flex flex-col gap-3 hover:border-text/30">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <BudgetIcon icon={b.icon} color={b.color} name={b.name} index={l.budgets.indexOf(b)} />
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{b.name}</p>
              <p className="text-xs text-muted">{category ?? 'Budget'}{b.archived_at ? ' · archived' : s && b.ends_on && b.ends_on <= s.period.end ? ` · ends ${formatDay(s.period.end)}` : ''}</p>
            </div>
          </div>
          <SharedBadge l={l} budgetId={b.id} />
        </div>
        {s ? (
          <>
            <p className="amount">
              <AnimatedAmount value={s.remainder} className={`text-xl font-semibold ${s.remainder < 0 ? 'text-danger-strong' : ''}`} />
              <span className="text-sm text-muted"> left of {formatIdr(s.available)}</span>
            </p>
            <ProgressBar value={s.spent + s.transfersOut} max={Math.max(s.available, 0)} index={index} label={`${b.name}: ${formatIdr(s.spent)} spent of ${formatIdr(s.available)}`} />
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

/** A category's colour; uncoloured ones rotate through the palette by their place in the list. */
export function categoryColor(l: Ledger, c: Category): string {
  return colorCss(c.color, categoryIndex(l, c))
}

/** The palette key a category shows: its own, or the one its place in the list gives it. */
export function categoryColorKey(l: Ledger, c: Category): string {
  return colorKey(c.color, categoryIndex(l, c))
}

const categoryIndex = (l: Ledger, c: Category) =>
  l.categories.filter((x) => x.owner_id === c.owner_id && x.type === c.type).findIndex((x) => x.id === c.id)

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const formatDay = (d: string) => dayFmt.format(new Date(d + 'T00:00:00Z'))

/** Category, note, budget, who, date, signed amount. */
export function TxItem({ l, t, showBudget = true }: { l: Ledger; t: Transaction; showBudget?: boolean }) {
  const cat = l.categories.find((c) => c.id === t.category_id)
  // A transfer names the other budget when the user can see it
  const other = t.transfer_id ? l.byId.get(l.transactions.find((x) => x.transfer_id === t.transfer_id && x.id !== t.id)?.budget_id ?? '')?.name : undefined
  const label = t.type === 'transfer_in' ? (other ? `Moved from ${other}` : 'Moved in')
    : t.type === 'transfer_out' ? (other ? `Moved to ${other}` : 'Moved out')
      : cat ? `${cat.name}${cat.archived_at ? ' (removed)' : ''}` : 'Uncategorised'
  const plus = t.type === 'topup' || t.type === 'transfer_in'
  const budget = l.byId.get(t.budget_id)?.name
  const meta = [t.note || null, showBudget ? budget : null, nameOf(l, t.created_by)].filter(Boolean).join(' · ')
  const icon = cat ? categoryIcon(cat) : null
  const body = (
    <div className="flex items-center gap-3 py-3">
      <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold ${cat ? '' : plus ? 'bg-lime/40' : 'bg-track'}`}
        style={cat ? { background: categoryColor(l, cat), color: textOn(cat.color) ?? 'var(--color-ink)' } : undefined}>
        {t.type.startsWith('transfer') ? '⇄' : icon ? <span className="text-lg leading-none">{icon}</span> : label.slice(0, 1)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{label}</p>
        <p className="truncate text-xs text-muted">{meta}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className={`amount font-semibold ${plus ? 'text-lime-strong' : 'text-danger-strong'}`}>{plus ? '+' : '−'}{formatIdr(t.amount)}</p>
        <p className="text-xs text-muted">{formatDay(t.date)}</p>
      </div>
    </div>
  )
  return <Link to={`/tx/${t.id}`} className="block rounded-input hover:bg-canvas">{body}</Link>
}
