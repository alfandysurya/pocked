import { useEffect, useRef, useState, type CSSProperties } from 'react'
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
import { AnimatedAmount, useSpringNumber } from '../../ui/AnimatedAmount'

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

/** True once the element has been on screen, so rings sweep in when you scroll to them, not before. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen || !ref.current) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setSeen(true) }, { threshold: 0.4 })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [seen])
  return [ref, seen] as const
}

/** A ring that sweeps clockwise from the top with a spring once it is on screen, its % counting up alongside.
 *  index staggers rings in a list. */
export function ProgressRing({ pct, size = 64, stroke = 7, color, index = 0, label }: { pct: number; size?: number; stroke?: number; color: string; index?: number; label: string }) {
  const [ref, seen] = useSeen<HTMLSpanElement>()
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const shownPct = seen ? pct : 0
  const fill = shownPct > 0 ? Math.max(shownPct, 2) : 0
  const style = { transitionDelay: `${index * 70 + 80}ms` } as CSSProperties
  return (
    <span ref={ref} className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - fill / 100)} className="pk-ring" style={{ ...style, opacity: fill ? 1 : 0 }} />
      </svg>
      <span className="absolute inset-0 grid place-items-center"><RingPct pct={shownPct} final={pct} className={label} /></span>
    </span>
  )
}

/** "32%" that counts up with the ring; screen readers get the final value. */
function RingPct({ pct, final, className }: { pct: number; final: number; className: string }) {
  const shown = useSpringNumber(pct, 1100)
  return <span className={`amount font-semibold ${className}`}><span aria-hidden>{shown}%</span><span className="sr-only">{final}%</span></span>
}

/** One line on where the goal stands: reached, what to add per period, or the target alone. */
export function goalLine(g: GoalProgress, b: Budget): string {
  if (g.reached) return 'Goal reached 🎉'
  if (!b.goal_date) return `${formatIdr(g.target - Math.max(g.saved, 0))} to go`
  if (g.perPeriod === null) return `Target date ${formatDate(b.goal_date)} has passed`
  return `Add ${formatIdr(g.perPeriod)} a period to reach it by ${formatDate(b.goal_date)}`
}

/** Home: laid out like a budget card (icon, name, badge), with the saved amount on the left and a ring on the right. */
export function GoalCard({ l, b, s, index = 0 }: { l: Ledger; b: Budget; s: PeriodSummary | null; index?: number }) {
  const g = progressOf(l, b, s)
  const color = g?.reached ? 'var(--lime)' : ringColor(b, l.budgets.indexOf(b))
  const category = l.categories.find((c) => c.id === b.category_id)?.name
  return (
    <Link to={`/budgets/${b.id}`} className="block rounded-card focus-visible:outline-offset-4">
      <Card className="pk-lift flex flex-col gap-3 hover:border-text/30">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <BudgetIcon icon={b.icon} color={b.color} name={b.name} index={l.budgets.indexOf(b)} />
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{b.name}</p>
              <p className="text-xs text-muted">{category ?? 'Savings goal'}{b.goal_date ? ` · by ${formatDate(b.goal_date)}` : ''}</p>
            </div>
          </div>
          <SharedBadge l={l} budgetId={b.id} />
        </div>
        {g ? (
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="amount"><AnimatedAmount value={g.saved} className="text-xl font-semibold" /></p>
              <p className="amount text-sm text-muted">of {formatIdr(g.target)}</p>
              <p className={`mt-1 text-xs ${g.reached ? 'font-semibold text-lime-strong' : 'text-muted'}`}>{goalLine(g, b)}</p>
            </div>
            <ProgressRing pct={g.pct} size={72} stroke={8} color={color} index={index} label="text-sm" />
          </div>
        ) : <p className="text-sm text-muted">Loading periods…</p>}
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
      <ProgressRing pct={g.pct} size={104} stroke={10} color={color} label="text-2xl" />
      <div className="min-w-0">
        <p className="text-sm text-muted">Saved</p>
        <p className="amount"><AnimatedAmount value={g.saved} className="text-2xl font-semibold" /></p>
        <p className="amount text-sm text-muted">of {formatIdr(g.target)}{b.goal_date ? ` by ${formatDate(b.goal_date)}` : ''}</p>
        <p className={`mt-2 text-sm ${g.reached ? 'font-semibold text-lime-strong' : ''}`}>{goalLine(g, b)}</p>
      </div>
    </Card>
  )
}
