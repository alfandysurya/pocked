// Dashboard (FR-5.2–5.4, FR-3.6) with CSV and PDF export (FR-6). State lives in the URL:
// /dashboard?offset=0&filter=all. Lazy-loaded with Recharts; the PDF code loads
// on first export.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, Select, useAction } from '../../ui/forms'
import { formatIdr } from '../../domain/money'
import { formatRange } from '../../domain/dates'
import { periodAtOffset } from '../../domain/summary'
import { changePct, dashboardReport, formatShare as pctText, trend, type DashboardReport, type ReportSource, type Totals } from '../../domain/report'
import { today } from '../../data/session'
import { useLedger, type Ledger } from '../../data/hooks'
import { PeriodChip, categoryColor } from '../budgets/parts'
import { BudgetBarsLegend, ChartCard, DataTable, HBarChart, TrendChart, type TrendDatum } from './charts'
import { Donut, foldSlices } from './Donut'
import { BudgetIcon, colorCss } from '../../ui/palette'
import { categoryIcon } from '../../ui/iconCatalog'
import { canExport, filterName, personName, reportSource } from './source'


export default function DashboardPage() {
  const l = useLedger()
  return (
    <div className="pk-stagger flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      {!l ? <p className="text-muted">Loading…</p> : <Dashboard l={l} />}
    </div>
  )
}

function Dashboard({ l }: { l: Ledger }) {
  const [params, setParams] = useSearchParams()
  const [day] = useState(today)
  const src = useMemo(() => reportSource(l), [l])
  const rawOffset = Number(params.get('offset') ?? 0)
  const offset = Number.isInteger(rawOffset) && rawOffset <= 0 ? rawOffset : 0
  const rawFilter = params.get('filter') ?? 'all'
  const filter = ['all', 'private', 'shared'].includes(rawFilter) || src.budgets.some((b) => b.id === rawFilter) ? rawFilter : 'all'
  const set = (next: Partial<Record<'offset' | 'filter', string>>) => {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) p.set(k, v)
    setParams(p, { replace: true })
  }

  const report = useMemo(() => dashboardReport(src, filter, day, offset), [src, filter, day, offset])
  const previous = useMemo(() => dashboardReport({ ...src, transactions: [] }, filter, day, offset - 1), [src, filter, day, offset])

  if (!src.budgets.length) {
    return (
      <Card className="flex flex-col gap-2">
        <p className="font-medium">No budgets yet</p>
        <p className="text-sm text-muted">Create a budget and log what you spend; the dashboard then shows each payday period here.</p>
      </Card>
    )
  }

  // Earliest period: stop once every budget in the filter is at or before its first period.
  const inFilter = filter === 'all' ? src.budgets : filter === 'private' ? src.budgets.filter((b) => !b.shared) : filter === 'shared' ? src.budgets.filter((b) => b.shared) : src.budgets.filter((b) => b.id === filter)
  const atStart = inFilter.every((b) => periodAtOffset(day, b.input.rules, offset).start <= b.input.firstPeriodStart)

  const active = l.budgets.filter((b) => !b.archived_at && src.budgets.some((s) => s.id === b.id))
  const archived = l.budgets.filter((b) => b.archived_at && src.budgets.some((s) => s.id === b.id))

  return (
    <>
      {/* One filter row above everything it scopes */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface p-2 lg:min-w-80">
          <button type="button" aria-label="Previous period" disabled={atStart} onClick={() => set({ offset: String(offset - 1) })}
            className="grid h-10 w-10 place-items-center rounded-full text-xl hover:bg-track disabled:opacity-30">‹</button>
          {report.span
            ? <PeriodChip start={report.span.start} end={report.span.end} note={report.periodsDiffer ? 'budget periods differ' : offset === 0 ? 'now' : undefined} />
            : <span className="text-sm text-muted">No budgets in this period</span>}
          <button type="button" aria-label="Next period" disabled={offset >= 0} onClick={() => set({ offset: String(offset + 1) })}
            className="grid h-10 w-10 place-items-center rounded-full text-xl hover:bg-track disabled:opacity-30">›</button>
        </div>
        <div className="lg:w-72">
          <Field label="Budgets">
            {(id) => (
              <Select id={id} value={filter} onChange={(e) => set({ filter: e.target.value })}>
                <option value="all">All budgets</option>
                <option value="private">All private</option>
                <option value="shared">All shared</option>
                <optgroup label="One budget">
                  {active.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  {archived.map((b) => <option key={b.id} value={b.id}>{b.name} (archived)</option>)}
                </optgroup>
              </Select>
            )}
          </Field>
        </div>
      </div>

      <PeriodView l={l} r={report} prev={previous.totals} hasPrev={previous.budgets.length > 0 && !atStart}
        trendView={<TrendView src={src} filter={filter} day={day} offset={offset} />} />

      <ExportCard l={l} src={src} filter={filter} day={day} offset={offset} report={report} />
    </>
  )
}

function Delta({ now, before, upIsGood, show }: { now: number; before: number; upIsGood: boolean; show: boolean }) {
  if (!show) return <p className="text-xs text-muted">No earlier period</p>
  const p = changePct(now, before)
  if (p === null) return <p className="text-xs text-muted">{now === before ? 'Same as last period' : 'Nothing last period'}</p>
  if (p === 0) return <p className="text-xs text-muted">Same as last period</p>
  const good = (p > 0) === upIsGood
  return (
    <p className={`text-xs font-medium ${good ? 'text-lime-strong' : 'text-danger-strong'}`}>
      <span aria-hidden>{p > 0 ? '▲' : '▼'}</span> {p > 0 ? 'Up' : 'Down'} {Math.abs(p)}% <span className="font-normal text-muted">vs last period</span>
    </p>
  )
}

const arrow = (d: string) => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
const ACCENTS = {
  spent: { card: { background: 'color-mix(in srgb, var(--danger) 10%, var(--surface))', borderColor: 'color-mix(in srgb, var(--danger) 35%, var(--border))' }, dot: 'bg-danger text-white', text: 'text-danger-strong', icon: arrow('M12 19V5M5 12l7-7 7 7') },
  topup: { card: { background: 'color-mix(in srgb, var(--lime) 14%, var(--surface))', borderColor: 'color-mix(in srgb, var(--lime) 45%, var(--border))' }, dot: 'bg-lime text-ink', text: 'text-lime-strong', icon: arrow('M12 5v14M19 12l-7 7-7-7') },
}

/** A tile label with a small info button. Tapping it shows a tooltip card under the icon, pointing at it, kept inside
 *  the screen; it is portalled to <body> so neighbouring tiles can't cover it. Tap anywhere, scroll or Escape to close. */
function InfoLabel({ label, info, children }: { label: string; info: string; children?: ReactNode }) {
  const [at, setAt] = useState<{ left: number; arrow: number; above: boolean; y: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const id = useId()
  const open = at !== null
  const toggle = () => {
    if (open || !btn.current) return setAt(null)
    const r = btn.current.getBoundingClientRect()
    const w = Math.min(272, window.innerWidth - 24)
    const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, 12), window.innerWidth - w - 12)
    // Above the icon, so the figure stays visible; below it when the tile is near the top of the screen
    const above = r.top > 170
    setAt({ left, arrow: r.left + r.width / 2 - left, above, y: above ? window.innerHeight - r.top + 6 : r.bottom + 6 })
  }
  useEffect(() => {
    if (!open) return
    const close = () => setAt(null)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    // Next tick, so the tap that opened it doesn't close it
    const t = setTimeout(() => { document.addEventListener('click', close); window.addEventListener('scroll', close, { passive: true }) }, 0)
    document.addEventListener('keydown', onKey)
    return () => { clearTimeout(t); document.removeEventListener('click', close); window.removeEventListener('scroll', close); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      {children}
      <span>{label}</span>
      <button ref={btn} type="button" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={`What is ${label}?`} onClick={toggle}
        className={`-my-2 -mr-2 ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors ${open ? 'text-text' : 'text-muted/70 hover:text-text'}`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="9.5" /><path d="M12 11v5.5" /><path d="M12 7.6v.01" strokeWidth="2.6" />
        </svg>
      </button>
      {at ? createPortal(
        <div id={id} role="tooltip" className="pk-tip fixed z-50 w-[min(17rem,calc(100vw-1.5rem))] rounded-2xl border border-white/15 px-4 py-3"
          style={{ left: at.left, ...(at.above ? { bottom: at.y } : { top: at.y }), transformOrigin: `${at.arrow}px ${at.above ? '100%' : '0'}` }}>
          <span aria-hidden className={`pk-tip-arrow absolute h-3 w-3 rotate-45 ${at.above ? '-bottom-[7px] rounded-br-[3px] border-r border-b' : '-top-[7px] rounded-tl-[3px] border-t border-l'} border-white/15`}
            style={{ left: at.arrow - 6, clipPath: at.above ? 'polygon(100% 0, 100% 100%, 0 100%)' : 'polygon(0 0, 100% 0, 0 100%)' }} />
          <p className="text-sm font-semibold text-text">{label}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">{info}</p>
        </div>,
        document.body,
      ) : null}
    </div>
  )
}

function StatTiles({ t, prev, hasPrev }: { t: Totals; prev: Totals; hasPrev: boolean }) {
  const tiles: { label: string; value: number; before: number; upIsGood: boolean; info: string }[] = [
    { label: 'Budgeted', value: t.amount, before: prev.amount, upIsGood: true, info: 'The amounts you set for your budgets and goals this period, before carry-overs and top-ups.' },
    { label: 'Remaining', value: t.remainder, before: prev.remainder, upIsGood: true, info: 'Budgeted + carried over from last period + top-ups − spent, plus or minus money moved between budgets.' },
    { label: 'Top-ups', value: t.topups, before: prev.topups, upIsGood: true, info: 'Extra money you put into budgets this period, on top of what was budgeted.' },
    { label: 'Spent', value: t.spent, before: prev.spent, upIsGood: false, info: 'All expenses recorded in these budgets this period.' },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((s) => {
        // Same accents as the Expense (red) and Top-up (lime) actions
        const tone = s.label === 'Spent' ? ACCENTS.spent : s.label === 'Top-ups' ? ACCENTS.topup : null
        return (
        <Card key={s.label} className="flex flex-col gap-1 p-4" style={tone?.card}>
          <InfoLabel label={s.label} info={s.info}>
            {tone ? <span aria-hidden className={`grid h-6 w-6 place-items-center rounded-full ${tone.dot}`}>{tone.icon}</span> : null}
          </InfoLabel>
          <p className={`amount text-xl font-semibold lg:text-2xl ${tone?.text ?? (s.label === 'Remaining' && s.value < 0 ? 'text-danger-strong' : '')}`}>{formatIdr(s.value)}</p>
          <Delta now={s.value} before={s.before} upIsGood={s.upIsGood} show={hasPrev} />
        </Card>
        )
      })}
    </div>
  )
}

function PeriodView({ l, r, prev, hasPrev, trendView }: { l: Ledger; r: DashboardReport; prev: Totals; hasPrev: boolean; trendView: ReactNode }) {
  return (
    <>
      <StatTiles t={r.totals} prev={prev} hasPrev={hasPrev} />

      <div className="grid gap-4 lg:grid-cols-2">
        {r.budgets.length > 1 ? <BudgetBreakdown l={l} r={r} /> : null}
        <CategoryBreakdown l={l} r={r} className={r.budgets.length > 1 ? '' : 'lg:col-span-2'} />

        {r.byMember.map((g) => (
          <ChartCard key={g.budgetId} title={`Who spent · ${g.label}`} subtitle="Expenses each member logged in this shared budget"
            table={<DataTable caption={`Spend by member in ${g.label}`} numeric={[1, 2]} head={['Member', 'Spent', 'Share']}
              rows={g.rows.map((m) => ({ key: m.userId, cells: [m.userId === l.me ? `${m.name} (you)` : m.name, formatIdr(m.amount), pctText(m.share)] }))} />}>
            <HBarChart data={g.rows.map((m) => ({ label: m.userId === l.me ? `${m.name} (you)` : m.name, amount: m.amount }))} color="lime" label="Spent" />
          </ChartCard>
        ))}

        <div className="lg:col-span-2">{trendView}</div>
      </div>
    </>
  )
}

/** Card shell for the two donuts: title, one-line subtitle, then the chart. */
function PieCard({ title, subtitle, children, className = '' }: { title: string; subtitle: string; children: ReactNode; className?: string }) {
  const id = useId()
  return (
    <Card className={`flex min-w-0 flex-col gap-4 ${className}`} aria-labelledby={id}>
      <div>
        <h2 id={id} className="text-lg font-medium">{title}</h2>
        <p className="text-xs text-muted">{subtitle}</p>
      </div>
      {children}
    </Card>
  )
}

/** How the period's budgeted money is split across budgets; each row also shows what is left in it. */
function BudgetBreakdown({ l, r }: { l: Ledger; r: DashboardReport }) {
  const slices = r.budgets.map((b) => {
    const budget = l.byId.get(b.id)
    const index = budget ? l.budgets.indexOf(budget) : 0
    const color = colorCss(budget?.color, index)
    const s = b.summary
    const usedPct = s.available > 0 ? Math.min(100, (s.spent / s.available) * 100) : s.spent > 0 ? 100 : 0
    return {
      key: b.id, label: b.label, amount: s.amount, color,
      icon: <BudgetIcon icon={budget?.icon ?? null} color={budget?.color ?? null} name={b.name} index={index} size={28} />,
      extra: (
        <div className="flex items-center gap-2 pl-[38px]">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-track">
            <div className={`h-full rounded-full ${s.remainder < 0 ? 'bg-danger' : 'bg-text/70'}`} style={{ width: `${usedPct}%` }} />
          </div>
          <span className={`amount shrink-0 text-xs ${s.remainder < 0 ? 'font-semibold text-danger-strong' : 'text-muted'}`}>
            {s.remainder < 0 ? `Over by ${formatIdr(-s.remainder)}` : `${formatIdr(s.remainder)} left`}
          </span>
        </div>
      ),
    }
  }).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount)
  return (
    <PieCard title="Budget breakdown" subtitle="How this period's budgeted money is split, and what is left in each">
      {slices.length ? <Donut slices={slices} totalLabel="Budgeted" ariaLabel="Budget breakdown" />
        : <p className="text-sm text-muted">No amounts budgeted in this period.</p>}
    </PieCard>
  )
}

/** Where the money went, by expense category: all budgets together, or one budget picked from the chips. */
function CategoryBreakdown({ l, r, className }: { l: Ledger; r: DashboardReport; className?: string }) {
  const [pick, setPick] = useState('all')
  const withSpend = r.budgets.filter((b) => b.summary.spent > 0)
  const chosen = r.budgets.length > 1 && withSpend.some((b) => b.id === pick) ? pick : 'all'
  const rows = chosen === 'all' ? r.byExpenseCategory : r.expenseCategoryByBudget[chosen] ?? []
  const cats = new Map(l.categories.map((c) => [c.id, c]))
  const slices = foldSlices(rows.map((c, i) => {
    const cat = c.id ? cats.get(c.id) : undefined
    const color = cat ? categoryColor(l, cat) : 'color-mix(in srgb, var(--text-muted) 35%, var(--mix-light))'
    const emoji = cat ? categoryIcon(cat) : null
    return {
      key: c.id ?? `none-${i}`, label: c.label, amount: c.amount, color,
      icon: <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm" style={{ background: color }}>{emoji ?? ''}</span>,
    }
  }))
  const name = chosen === 'all' ? (r.budgets.length > 1 ? 'all budgets' : r.budgets[0]?.label ?? '') : r.budgets.find((b) => b.id === chosen)?.label ?? ''
  return (
    <PieCard title="Spending by category" subtitle={`What the money in ${name} was spent on`} className={className}>
      {r.budgets.length > 1 && withSpend.length > 1 ? (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Budget">
          {[{ id: 'all', label: 'All budgets' }, ...withSpend.map((b) => ({ id: b.id, label: b.label }))].map((o) => (
            <button key={o.id} type="button" aria-pressed={chosen === o.id} onClick={() => setPick(o.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${chosen === o.id ? 'border-text bg-text text-on-text' : 'border-border hover:bg-canvas'}`}>
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
      {slices.length ? <Donut key={chosen} slices={slices} totalLabel="Spent" ariaLabel={`Spending by category in ${name}`} />
        : <p className="text-sm text-muted">Nothing spent in this period.</p>}
    </PieCard>
  )
}

function TrendView({ src, filter, day, offset }: { src: ReportSource; filter: string; day: string; offset: number }) {
  const points = useMemo(() => trend(src, filter, day, offset, 6), [src, filter, day, offset])
  const data: TrendDatum[] = points.map((p) => {
    const avail = Math.max(0, p.totals.available)
    return {
      key: String(p.offset), start: p.span?.start ?? '', end: p.span?.end ?? '', spent: p.totals.spent, available: p.totals.available,
      within: Math.min(p.totals.spent, avail), over: Math.max(0, p.totals.spent - avail), left: Math.max(0, avail - p.totals.spent),
    }
  })
  return (
    <ChartCard title="Last 6 periods" subtitle="Spent against what was available, oldest on the left. Ends at the period picked above"
      table={<DataTable caption="Totals of the last 6 periods" numeric={[1, 2, 3, 4]} head={['Period', 'Budgeted', 'Top-ups', 'Spent', 'Remaining']}
        rows={points.map((p) => ({
          key: String(p.offset), danger: p.totals.remainder < 0 ? [4] : [],
          cells: [p.span ? formatRange(p.span.start, p.span.end) : '—', formatIdr(p.totals.amount), formatIdr(p.totals.topups), formatIdr(p.totals.spent), formatIdr(p.totals.remainder)],
        }))} />}>
      <BudgetBarsLegend />
      <TrendChart data={data} />
    </ChartCard>
  )
}

function ExportCard({ l, src, filter, day, offset, report }: { l: Ledger; src: ReportSource; filter: string; day: string; offset: number; report: DashboardReport }) {
  const { run, busy, error } = useAction()
  const leftOut = report.budgets.filter((b) => !canExport(l, b.id))
  const allowed = { ...src, budgets: src.budgets.filter((b) => canExport(l, b.id)) }
  const exportable = report.budgets.length - leftOut.length
  const exportReport = () => dashboardReport(allowed, filter, day, offset)

  const csv = () => run(async () => {
    const { downloadCsv } = await import('../export/csv')
    await downloadCsv(exportReport(), allowed)
  })
  const pdf = () => run(async () => {
    const [{ buildReport, loadFonts, pdfFileName }, { saveFile }] = await Promise.all([import('../export/pdf'), import('../export/csv')])
    const r = exportReport()
    if (!r.span) return
    const doc = buildReport(r, {
      filterName: filterName(l, filter), generatedOn: day, user: l.me ? personName(l, l.me) : '', leftOut: leftOut.map((b) => b.label),
    }, await loadFonts())
    await saveFile(doc.output('blob'), pdfFileName(r.span.start, r.span.end))
  })

  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-medium">Export this view</h2>
        <p className="text-xs text-muted">The CSV lists every record; the PDF is a one-page summary with a chart. Both are made on this device.</p>
      </div>
      {leftOut.length ? (
        <p className="rounded-input bg-track p-3 text-sm">
          {exportable ? 'Left out of exports' : 'You cannot export'} because the owner has not given you the export privilege: {leftOut.map((b) => b.label).join(', ')}.
        </p>
      ) : null}
      {exportable > 0 ? (
        <div className="flex flex-wrap gap-2">
          <PillButton type="button" disabled={busy} onClick={() => void csv()}>Download CSV</PillButton>
          <PillButton type="button" variant="secondary" disabled={busy} onClick={() => void pdf()}>Download PDF</PillButton>
        </div>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  )
}
