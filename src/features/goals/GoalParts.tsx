import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { BudgetIcon, colorCss } from '../../ui/palette'
import { formatIdr } from '../../domain/money'
import { formatDate } from '../../domain/dates'
import { goalProgress, type GoalProgress } from '../../domain/goal'
import type { PeriodSummary } from '../../domain/summary'
import { today } from '../../data/session'
import type { Ledger } from '../../data/hooks'
import type { Budget } from '../../data/types'
import { SharedBadge } from '../budgets/parts'

export const isGoal = (b: Budget) => Boolean(b.goal_amount)

/** Rings need a strong colour to read on the track: light palette shades use their full colour. */
export function ringColor(b: Budget, index: number): string {
  const key = b.color?.replace(/-light$/, '') ?? null
  return key === 'stone' ? 'var(--text-muted)' : colorCss(key, index)
}

/** The goal's progress now, from its current balance; null while the budget's periods load. */
export function progressOf(l: Ledger, b: Budget, s: PeriodSummary | null): GoalProgress | null {
  const input = l.inputs.get(b.id)
  if (!s || !input || !b.goal_amount) return null
  return goalProgress(s.remainder, b.goal_amount, input.rules, today(), b.goal_date)
}

/** A ring that fills clockwise from the top; it springs in like the bars. */
export function ProgressRing({ pct, size = 64, stroke = 7, color, children }: { pct: number; size?: number; stroke?: number; color: string; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(pct, pct > 0 ? 2 : 0) / 100)} className="pk-ring" />
      </svg>
      <span className="absolute inset-0 grid place-items-center">{children}</span>
    </span>
  )
}

/** One line on where the goal stands: reached, what to add per period, or the target alone. */
export function goalLine(g: GoalProgress, b: Budget): string {
  if (g.reached) return 'Goal reached 🎉'
  if (!b.goal_date) return `${formatIdr(g.target - Math.max(g.saved, 0))} to go`
  if (g.perPeriod === null) return `Target date ${formatDate(b.goal_date)} has passed`
  return `Add ${formatIdr(g.perPeriod)} a period to reach it by ${formatDate(b.goal_date)}`
}

/** Home: a goal as a ring that fills up, never as spending. */
export function GoalCard({ l, b, s, index = 0 }: { l: Ledger; b: Budget; s: PeriodSummary | null; index?: number }) {
  const g = progressOf(l, b, s)
  const color = g?.reached ? 'var(--lime)' : ringColor(b, index)
  return (
    <Link to={`/budgets/${b.id}`} className="block rounded-card focus-visible:outline-offset-4">
      <Card className="pk-lift flex items-center gap-4 hover:border-text/30">
        <ProgressRing pct={g?.pct ?? 0} size={68} color={color}>
          <span className="amount text-sm font-semibold">{g ? `${g.pct}%` : ''}</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-2">
              <BudgetIcon icon={b.icon} color={b.color} name={b.name} index={index} size={28} />
              <span className="truncate text-lg font-semibold">{b.name}</span>
            </p>
            <SharedBadge l={l} budgetId={b.id} />
          </div>
          {g ? (
            <>
              <p className="amount mt-1"><span className="font-semibold">{formatIdr(g.saved)}</span><span className="text-sm text-muted"> of {formatIdr(g.target)}</span></p>
              <p className={`mt-0.5 text-xs ${g.reached ? 'font-semibold text-lime-strong' : 'text-muted'}`}>{goalLine(g, b)}</p>
            </>
          ) : <p className="text-sm text-muted">Loading…</p>}
        </div>
      </Card>
    </Link>
  )
}

/** Goal page: big ring with saved vs target and the plan to get there. */
export function GoalHero({ l, b, s }: { l: Ledger; b: Budget; s: PeriodSummary | null }) {
  const g = progressOf(l, b, s)
  if (!g) return null
  const color = g.reached ? 'var(--lime)' : ringColor(b, l.budgets.indexOf(b))
  return (
    <Card className="flex items-center gap-5">
      <ProgressRing pct={g.pct} size={104} stroke={10} color={color}>
        <span className="amount text-2xl font-semibold">{g.pct}%</span>
      </ProgressRing>
      <div className="min-w-0">
        <p className="text-sm text-muted">Saved</p>
        <p className="amount text-2xl font-semibold">{formatIdr(g.saved)}</p>
        <p className="amount text-sm text-muted">of {formatIdr(g.target)}{b.goal_date ? ` by ${formatDate(b.goal_date)}` : ''}</p>
        <p className={`mt-2 text-sm ${g.reached ? 'font-semibold text-lime-strong' : ''}`}>{goalLine(g, b)}</p>
      </div>
    </Card>
  )
}
