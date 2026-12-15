// Dashboard charts. Colours come from the design tokens: lime for spending, orange for top-ups,
// the track grey for what is available, danger only for overspend (a status, never a series).
// Every chart sits in a ChartCard whose "Show as table" toggle renders the same numbers as a table.
import { useEffect, useId, useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '../../ui/Card'
import { formatIdr } from '../../domain/money'
import { formatRange } from '../../domain/dates'
import { useTheme } from '../../app/theme'

const LIGHT = {
  lime: '#A3D14A', orange: '#F6A55B', track: '#EDEDE8', danger: '#E5484D',
  text: '#161616', muted: '#6F6F69', grid: '#E7E7E2', axis: '#C9C9C3',
}
const DARK: typeof LIGHT = {
  lime: '#A3D14A', orange: '#F0A05A', track: '#2A2A27', danger: '#F0575C',
  text: '#F2F2EF', muted: '#A5A59E', grid: '#2D2D2A', axis: '#45453F',
}
/** Chart colours for the theme on screen (SVG attributes can't read CSS variables everywhere). Components that use
 *  them call useTheme() so they redraw when the theme changes. */
export const COLORS: typeof LIGHT = new Proxy(LIGHT, { get: (_t, k: keyof typeof LIGHT) => (document.documentElement.dataset.theme === 'dark' ? DARK : LIGHT)[k] })

const compact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 })
/** Axis ticks: "1,5 jt". */
export const compactIdr = (v: number) => (v === 0 ? '0' : compact.format(v))

/** Four clean steps (1, 2, 2.5 or 5 × 10^n) from 0 past `max`, for the value axis. */
export function niceTicks(max: number, steps = 4): number[] {
  if (max <= 0) return [0]
  const raw = max / steps
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const shortDay = (d: string) => dayFmt.format(new Date(d + 'T00:00:00Z'))

export function ChartCard({ title, subtitle, children, table, className = '' }: {
  title: string; subtitle?: ReactNode; children: ReactNode; table: ReactNode; className?: string
}) {
  const [asTable, setAsTable] = useState(false)
  const id = useId()
  const [ref, near] = useNearViewport<HTMLDivElement>()
  return (
    <Card ref={ref} className={`flex min-w-0 flex-col gap-3 ${className}`} aria-labelledby={id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="text-lg font-medium">{title}</h2>
          {subtitle ? <p className="text-xs text-muted">{subtitle}</p> : null}
        </div>
        <button type="button" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}
          className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-canvas">
          {asTable ? 'Show as chart' : 'Show as table'}
        </button>
      </div>
      {/* Charts draw only once their card nears the screen: the dashboard opens fast, and each chart's bars
          grow as you scroll to it. */}
      {asTable ? <div className="overflow-x-auto">{table}</div> : near ? children : <div className="min-h-48" aria-hidden />}
    </Card>
  )
}

/** True once the element has come within 200 px of the viewport (and stays true). */
function useNearViewport<T extends Element>(): [(el: T | null) => void, boolean] {
  const [near, setNear] = useState(typeof IntersectionObserver === 'undefined')
  const [el, setEl] = useState<T | null>(null)
  useEffect(() => {
    if (near || !el) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true) }, { rootMargin: '200px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [el, near])
  return [setEl, near]
}

/** Plain table for the "Show as table" views; numeric columns right-aligned with tabular figures. */
export function DataTable({ caption, head, rows, numeric = [] }: {
  caption: string; head: string[]; rows: { key: string; cells: ReactNode[]; danger?: number[] }[]; numeric?: number[]
}) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-border text-left text-xs text-muted">
          {head.map((h, i) => <th key={h} scope="col" className={`py-2 pr-3 font-medium ${numeric.includes(i) ? 'text-right' : ''}`}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.length ? rows.map((r) => (
          <tr key={r.key} className="border-b border-border last:border-0">
            {r.cells.map((c, i) => i === 0
              ? <th key={i} scope="row" className="py-2 pr-3 text-left font-medium">{c}</th>
              : <td key={i} className={`py-2 pr-3 ${numeric.includes(i) ? 'amount text-right' : ''} ${r.danger?.includes(i) ? 'text-danger-strong' : ''}`}>{c}</td>)}
          </tr>
        )) : <tr><td colSpan={head.length} className="py-3 text-muted">Nothing in this period.</td></tr>}
      </tbody>
    </table>
  )
}

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color: string }[] }) {
  return (
    <div className="rounded-input border border-border bg-surface px-3 py-2 text-xs shadow-sm">
      <p className="mb-1 text-muted">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-0.5 w-3 rounded" style={{ background: r.color }} />
          <span className="amount font-semibold">{r.value}</span>
          <span className="text-muted">{r.label}</span>
        </p>
      ))}
    </div>
  )
}

const tick = { fill: COLORS.muted, fontSize: 12 }

/** Horizontal bars, one series (nominal categories all take the same hue); value at the bar end. */
export function HBarChart({ data, color, label }: { data: { label: string; amount: number }[]; color: 'lime' | 'orange'; label: string }) {
  useTheme()
  const fill = COLORS[color]
  if (!data.length) return <p className="text-sm text-muted">Nothing in this period.</p>
  const height = data.length * 36 + 8
  return (
    <div className="pk-hbars" role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${formatIdr(d.amount)}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 96, bottom: 4, left: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide domain={[0, 'dataMax']} />
          <YAxis type="category" dataKey="label" width={120} tick={tick} tickLine={false} axisLine={{ stroke: COLORS.axis }} interval={0} />
          <Tooltip cursor={{ fill: COLORS.track, opacity: 0.5 }} isAnimationActive={false}
            content={({ active, payload }) => active && payload?.length
              ? <TooltipBox title={String(payload[0].payload.label)} rows={[{ label, value: formatIdr(Number(payload[0].value)), color: fill }]} /> : null} />
          <Bar dataKey="amount" fill={fill} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
            <LabelList dataKey="amount" position="right" formatter={(v: unknown) => formatIdr(Number(v))} style={{ fill: COLORS.text, fontSize: 12, fontWeight: 600 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Spending per day; the peak day is labelled, the rest are in the tooltip and the table. */
export function DailyChart({ data }: { data: { date: string; amount: number }[] }) {
  useTheme()
  const peak = data.reduce((m, d, i) => (d.amount > (data[m]?.amount ?? 0) ? i : m), 0)
  const total = data.reduce((n, d) => n + d.amount, 0)
  if (!total) return <p className="text-sm text-muted">Nothing spent in this period.</p>
  const dailyTicks = niceTicks(data[peak].amount)
  return (
    <div className="pk-vbars" role="img" aria-label={`Daily spending, highest ${formatIdr(data[peak].amount)} on ${shortDay(data[peak].date)}. Use Show as table for every day.`}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 22, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis dataKey="date" tickFormatter={shortDay} tick={tick} tickLine={false} axisLine={{ stroke: COLORS.axis }} minTickGap={24} />
          <YAxis tickFormatter={compactIdr} tick={tick} tickLine={false} axisLine={false} width={52} ticks={dailyTicks} domain={[0, dailyTicks.at(-1) ?? 0]} />
          <Tooltip cursor={{ fill: COLORS.track, opacity: 0.6 }} isAnimationActive={false}
            content={({ active, payload }) => active && payload?.length
              ? <TooltipBox title={shortDay(String(payload[0].payload.date))} rows={[{ label: 'spent', value: formatIdr(Number(payload[0].value)), color: COLORS.lime }]} /> : null} />
          <Bar dataKey="amount" fill={COLORS.lime} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
            <LabelList dataKey="amount" position="top"
              content={(p) => {
                const { index, x, y, width } = p as { index?: number; x?: number; y?: number; width?: number }
                if (index !== peak || x === undefined || y === undefined) return null
                return <text x={Number(x) + Number(width ?? 0) / 2} y={Number(y) - 6} textAnchor="middle" fontSize={12} fontWeight={600} fill={COLORS.text}>{compactIdr(data[peak].amount)}</text>
              }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Track = available, lime = spent within it, danger = overspend beyond it. Same encoding as the PDF. */
export function BudgetBars({ rows }: { rows: { key: string; label: string; sub?: string; available: number; spent: number; remainder: number }[] }) {
  if (!rows.length) return <p className="text-sm text-muted">No budgets in this selection.</p>
  const max = Math.max(1, ...rows.map((r) => Math.max(r.available, r.spent)))
  return (
    <ul className="flex flex-col gap-4">
      {rows.map((r, i) => {
        const avail = Math.max(0, r.available)
        const within = Math.min(r.spent, avail)
        const over = Math.max(0, r.spent - avail)
        return (
          <li key={r.key} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="min-w-0 font-medium">{r.label}{r.sub ? <span className="ml-1 text-xs font-normal text-muted">{r.sub}</span> : null}</span>
              <span className="amount shrink-0 text-muted"><span className={`font-semibold ${over ? 'text-danger-strong' : 'text-text'}`}>{formatIdr(r.spent)}</span> of {formatIdr(r.available)}</span>
            </div>
            <div role="img" aria-label={`${r.label}: ${formatIdr(r.spent)} spent of ${formatIdr(r.available)} available, ${formatIdr(r.remainder)} remaining`}
              className="relative h-3 w-full">
              {avail > 0 ? <div className="pk-frost pk-grow-x absolute inset-y-0 left-0 rounded-full" style={{ width: `${(avail / max) * 100}%`, ['--i' as string]: i }} /> : null}
              {within > 0 ? (
                <div className="absolute inset-y-0 left-0" style={{ width: `${(within / max) * 100}%` }}>
                  <div aria-hidden className="pk-grow-x pk-bar-glow rounded-full bg-lime" style={{ ['--i' as string]: i + 1 }} />
                  <div className="pk-grow-x hatch relative h-full rounded-full" style={{ ['--i' as string]: i + 1 }} />
                </div>
              ) : null}
              {over > 0 ? (
                <div className="absolute inset-y-0" style={{ left: `calc(${(avail / max) * 100}% + ${avail ? 2 : 0}px)`, width: `calc(${(over / max) * 100}% - ${avail ? 2 : 0}px)` }}>
                  <div aria-hidden className="pk-grow-x pk-bar-glow rounded-r-full bg-danger" style={{ ['--i' as string]: i + 3 }} />
                  <div className="pk-grow-x relative h-full rounded-r-full bg-danger" style={{ ['--i' as string]: i + 3 }} />
                </div>
              ) : null}
            </div>
            <p className={`amount text-xs ${r.remainder < 0 ? 'font-semibold text-danger-strong' : 'text-muted'}`}>
              {r.remainder < 0 ? `Overspent by ${formatIdr(-r.remainder)}` : `${formatIdr(r.remainder)} left`}
            </p>
          </li>
        )
      })}
    </ul>
  )
}

export function BudgetBarsLegend() {
  const items: [string, string][] = [['bg-track', 'Available'], ['hatch', 'Spent'], ['bg-danger', 'Overspent']]
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legend">
      {items.map(([c, t]) => <li key={t} className="flex items-center gap-1.5"><span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-sm ${c}`} />{t}</li>)}
    </ul>
  )
}

export type TrendDatum = { key: string; start: string; end: string; within: number; left: number; over: number; spent: number; available: number }

/** Last six periods: each column is what was available, lime up to what was spent, danger past it. */
export function TrendChart({ data }: { data: TrendDatum[] }) {
  useTheme()
  const label = (d: TrendDatum) => (d.start ? formatRange(d.start, d.end) : '')
  const rows = data.map((d) => ({ ...d, name: d.start ? shortDay(d.start) : '' }))
  const ticks = niceTicks(Math.max(...data.map((d) => Math.max(d.available, d.spent))))
  return (
    <div className="pk-vbars" role="img" aria-label={`Spent against available, last ${data.length} periods: ${data.map((d) => `${label(d)} ${formatIdr(d.spent)} of ${formatIdr(d.available)}`).join('; ')}`}>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: COLORS.axis }} />
          <YAxis tickFormatter={compactIdr} tick={tick} tickLine={false} axisLine={false} width={52} ticks={ticks} domain={[0, ticks.at(-1) ?? 0]} />
          <Tooltip cursor={{ fill: COLORS.track, opacity: 0.5 }} isAnimationActive={false}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as TrendDatum
              return <TooltipBox title={label(d)} rows={[
                { label: 'spent', value: formatIdr(d.spent), color: d.over ? COLORS.danger : COLORS.lime },
                { label: 'available', value: formatIdr(d.available), color: COLORS.axis },
              ]} />
            }} />
          <Bar dataKey="within" stackId="a" fill={COLORS.lime} maxBarSize={24} isAnimationActive={false}>
            {rows.map((d) => <Cell key={d.key} radius={(d.left || d.over ? [0, 0, 0, 0] : [4, 4, 0, 0]) as unknown as number} />)}
          </Bar>
          <Bar dataKey="over" stackId="a" fill={COLORS.danger} maxBarSize={24} isAnimationActive={false}>
            {rows.map((d) => <Cell key={d.key} radius={[4, 4, 0, 0] as unknown as number} />)}
          </Bar>
          <Bar dataKey="left" stackId="a" fill={COLORS.track} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
