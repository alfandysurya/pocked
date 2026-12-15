import { formatIdr } from '../../domain/money'
import type { Allocation } from '../../domain/plan'
import { ColorDot, colorCss } from '../../ui/palette'
import { useIncomeMask } from '../../ui/hideIncome'

/** One segmented bar of the budgets against income, a legend with shares, and the unallocated gap. */
export function AllocationBar({ a }: { a: Allocation }) {
  const over = a.unallocated < 0
  const mask = useIncomeMask()
  // When over-allocated the bar spans what is allocated, and a mark shows where income ends
  const incomeMark = over && a.allocated > 0 ? (a.income / a.allocated) * 100 : null
  const summary = a.income > 0
    ? over ? `Over-allocated by ${mask(formatIdr(-a.unallocated))}` : `${formatIdr(a.allocated)} of ${mask(formatIdr(a.income))} allocated, ${mask(formatIdr(a.unallocated))} unallocated`
    : `${formatIdr(a.allocated)} planned, no income entered`
  return (
    <div className="flex flex-col gap-3">
      <div role="img" aria-label={summary} className="relative">
        <div aria-hidden className="absolute inset-0 flex">
          {a.segments.map((s, i) => (
            <div key={s.id} className="pk-spring-width h-full" style={{ width: `${s.pct}%` }}>
              <div className="pk-grow-x pk-bar-glow rounded-full" style={{ background: colorCss(s.color, i), ['--i' as string]: i }} />
            </div>
          ))}
        </div>
        <div className="pk-frost relative flex h-5 w-full overflow-hidden rounded-full">
          {a.segments.map((s, i) => (
            <div key={s.id} className="pk-spring-width h-full border-r-2 border-surface last:border-r-0" style={{ width: `${s.pct}%` }}>
              <div className="pk-grow-x h-full" style={{ background: colorCss(s.color, i), ['--i' as string]: i }} />
            </div>
          ))}
        </div>
        {incomeMark !== null ? (
          <div aria-hidden className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-danger" style={{ left: `calc(${incomeMark}% - 1px)` }} />
        ) : null}
      </div>
      <ul className="grid gap-2 text-sm sm:grid-cols-2">
        {a.segments.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            <ColorDot color={s.color} index={i} />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="amount font-medium">{s.incomePct !== null ? `${s.incomePct}%` : '–'}</span>
          </li>
        ))}
        {a.unallocated > 0 ? (
          <li className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-3 w-3 shrink-0 rounded-full border border-dashed border-muted bg-track" />
            <span className="min-w-0 flex-1 truncate text-muted">Unallocated</span>
            <span className="amount font-medium">{a.gapPct}%</span>
          </li>
        ) : null}
      </ul>
    </div>
  )
}
