// Donut chart with its legend, drawn as plain SVG so slices can wear the app's own budget and category
// colours (CSS variables). Each slice is a stroked arc with a small gap; the centre shows the total, or the
// slice under the pointer/finger. The legend lists every slice with its amount and share, so no number
// depends on reading an angle or a colour.
import { useEffect, useState, type ReactNode } from 'react'
import { formatIdr } from '../../domain/money'
import { formatShare } from '../../domain/report'

export type Slice = { key: string; label: string; amount: number; color: string; icon?: ReactNode; extra?: ReactNode }

/** At most `max` slices: the rest fold into one "Other" slice, so the ring stays readable. */
export function foldSlices(slices: Slice[], max = 6, otherColor = 'var(--track)'): Slice[] {
  const sorted = slices.filter((s) => s.amount > 0).sort((a, b) => b.amount - a.amount)
  if (sorted.length <= max) return sorted
  const rest = sorted.slice(max - 1)
  return [...sorted.slice(0, max - 1), {
    key: 'other', label: `Other (${rest.length})`, color: otherColor,
    amount: rest.reduce((n, s) => n + s.amount, 0),
  }]
}

const R = 42
const C = 2 * Math.PI * R

export function Donut({ slices, totalLabel, ariaLabel }: { slices: Slice[]; totalLabel: string; ariaLabel: string }) {
  const [active, setActive] = useState<string | null>(null)
  const [drawn, setDrawn] = useState(false)
  useEffect(() => { const t = requestAnimationFrame(() => setDrawn(true)); return () => cancelAnimationFrame(t) }, [])
  const total = slices.reduce((n, s) => n + s.amount, 0)
  const on = slices.find((s) => s.key === active)
  const gap = slices.length > 1 ? 1.2 : 0 // arc units between slices

  const lens = slices.map((s) => (total ? (s.amount / total) * C : 0))
  const arcs = slices.map((s, i) => ({ s, start: lens.slice(0, i).reduce((n, v) => n + v, 0), len: Math.max(0, lens[i] - gap) }))

  return (
    <div className="@container"><div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-center @2xl:gap-6">
      <div className="relative mx-auto aspect-square w-48 shrink-0 @2xl:mx-0 @2xl:w-44" role="img"
        aria-label={`${ariaLabel}: ${slices.map((s) => `${s.label} ${formatIdr(s.amount)}, ${formatShare(total ? s.amount / total : 0)}`).join('; ')}`}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" onPointerLeave={() => setActive(null)}>
          <circle cx="50" cy="50" r={R} fill="none" style={{ stroke: 'var(--track)' }} strokeWidth="13" />
          {arcs.map(({ s, start: from, len }) => (
            <circle key={s.key} cx="50" cy="50" r={R} fill="none" strokeWidth={active === s.key ? 15 : 13}
              strokeDasharray={`${drawn ? len : 0} ${C}`} strokeDashoffset={-from}
              onPointerEnter={() => setActive(s.key)} onClick={() => setActive(active === s.key ? null : s.key)}
              className="cursor-pointer"
              style={{
                stroke: s.color, opacity: active && active !== s.key ? 0.35 : 1,
                transition: 'stroke-dasharray 700ms cubic-bezier(.2,.8,.2,1), opacity 150ms, stroke-width 150ms',
              }} />
          ))}
        </svg>
        <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div className="max-w-[70%]">
            <p className="truncate text-xs text-muted">{on ? on.label : totalLabel}</p>
            <p className="amount text-base font-semibold leading-tight">{formatIdr(on ? on.amount : total)}</p>
            {on ? <p className="text-xs font-medium text-muted">{formatShare(total ? on.amount / total : 0)}</p> : null}
          </div>
        </div>
      </div>

      <ul className="flex min-w-0 flex-1 flex-col" aria-label="Legend">
        {slices.map((s) => (
          <li key={s.key} onPointerEnter={() => setActive(s.key)} onPointerLeave={() => setActive(null)}
            className={`flex flex-col gap-1 border-b border-border py-2 transition-opacity last:border-0 ${active && active !== s.key ? 'opacity-50' : ''}`}>
            <div className="flex items-center gap-2.5">
              {s.icon ?? <span aria-hidden className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ background: s.color }} />}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.label}</span>
              <span className="amount text-sm font-semibold">{formatIdr(s.amount)}</span>
              <span className="w-11 shrink-0 text-right text-xs font-medium text-muted">{formatShare(total ? s.amount / total : 0)}</span>
            </div>
            {s.extra}
          </li>
        ))}
      </ul>
    </div></div>
  )
}
