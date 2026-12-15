// Budget and category colours from the design palette (PRD: lime, yellow, orange, then their
// lighter tints), plus a small set of budget icons. Rows store the key, so tokens can be tuned.
import { useEffect, useId, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ICON_GROUPS, iconName, searchIcons, suggestIcons, type IconEntry } from './iconCatalog'

export const COLORS = [
  { key: 'lime', label: 'Lime', css: 'var(--lime)' },
  { key: 'yellow', label: 'Yellow', css: 'var(--yellow)' },
  { key: 'orange', label: 'Orange', css: 'var(--orange)' },
  { key: 'lime-light', label: 'Light lime', css: 'color-mix(in srgb, var(--lime) 45%, var(--mix-light))' },
  { key: 'yellow-light', label: 'Light yellow', css: 'color-mix(in srgb, var(--yellow) 45%, var(--mix-light))' },
  { key: 'orange-light', label: 'Light orange', css: 'color-mix(in srgb, var(--orange) 45%, var(--mix-light))' },
  { key: 'stone', label: 'Stone', css: 'color-mix(in srgb, var(--text-muted) 35%, var(--mix-light))' },
] as const
export type ColorKey = (typeof COLORS)[number]['key']

/** CSS colour for a stored key; without one, colours rotate through the palette by position. */
const colorOf = (key: string | null | undefined, index: number) =>
  COLORS.find((c) => c.key === key) ?? COLORS[((index % COLORS.length) + COLORS.length) % COLORS.length]

export function colorCss(key: string | null | undefined, index = 0): string {
  return colorOf(key, index).css
}

export function colorKey(key: string | null | undefined, index = 0): string {
  return colorOf(key, index).key
}

export const BUDGET_ICONS = ['🛒', '🍜', '🏠', '💡', '🚗', '🎓', '💊', '👶', '🐾', '🎁', '✈️', '🎉', '📱', '☕', '🐷', '💰'] as const

/** Round badge: the budget's icon on its colour, or its first letter. */
export function BudgetIcon({ icon, color, name, index = 0, size = 40 }: { icon: string | null; color: string | null; name: string; index?: number; size?: number }) {
  const style: CSSProperties = { background: colorCss(color, index), width: size, height: size, fontSize: size * 0.48 }
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-semibold text-ink" style={style}>
      {icon || name.trim().slice(0, 1).toUpperCase() || '·'}
    </span>
  )
}

export function ColorDot({ color, index = 0, className = '' }: { color: string | null | undefined; index?: number; className?: string }) {
  return <span aria-hidden className={`inline-block h-3 w-3 shrink-0 rounded-full border border-black/10 ${className}`} style={{ background: colorCss(color, index) }} />
}

/** Radio swatches for the palette. */
export function ColorPicker({ label, value, onChange }: { label: string; value: string | null; onChange: (v: ColorKey) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {COLORS.map((c) => (
        <button key={c.key} type="button" role="radio" aria-checked={value === c.key} aria-label={c.label} title={c.label}
          onClick={() => onChange(c.key)}
          className={`grid h-11 w-11 place-items-center rounded-full border-2 ${value === c.key ? 'border-text' : 'border-transparent'}`}>
          <span className="h-8 w-8 rounded-full border border-black/10" style={{ background: c.css }} />
        </button>
      ))}
    </div>
  )
}

/** Icon choice for a budget or category: None, the current icon and icons that suit the name, plus "More icons",
 *  which opens a searchable catalogue grouped by theme with a name under each icon. */
export function IconPicker({ label, value, onChange, name = '' }: { label: string; value: string | null; onChange: (v: string | null) => void; name?: string }) {
  const [open, setOpen] = useState(false)
  const suggested = suggestIcons(name, 6).map((e) => e.icon)
  const quick = [...new Set([...(value ? [value] : []), ...suggested, ...BUDGET_ICONS])].slice(0, 10)
  const chip = (on: boolean) => `grid h-11 w-11 place-items-center rounded-full border text-xl ${on ? 'border-text bg-track' : 'border-border bg-surface'}`
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)}
          className={`grid h-11 min-w-11 place-items-center rounded-full border px-3 text-xs font-medium ${value === null ? 'border-text bg-text text-on-text' : 'border-border bg-surface'}`}>
          None
        </button>
        {quick.map((i) => (
          <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={iconName(i)} title={iconName(i)} onClick={() => onChange(i)} className={chip(value === i)}>
            {i}
          </button>
        ))}
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
          className="inline-flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-track">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          More icons
        </button>
      </div>
      {suggested.length ? <p className="text-xs text-muted">Suggested for “{name.trim()}” come first.</p> : null}
      {open ? <IconSheet label={label} value={value} name={name} onClose={() => setOpen(false)} onPick={(i) => { onChange(i); setOpen(false) }} /> : null}
    </div>
  )
}

function IconSheet({ label, value, name, onPick, onClose }: { label: string; value: string | null; name: string; onPick: (i: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [group, setGroup] = useState<string>('all')
  const id = useId()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const html = document.documentElement; const prev = html.style.overflow; html.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); html.style.overflow = prev }
  }, [onClose])
  const results = q.trim() ? searchIcons(q, 120) : null
  const suggested = !q.trim() ? suggestIcons(name, 8) : []
  const groups = ICON_GROUPS.filter((x) => group === 'all' || x.key === group)
  const cell = (e: IconEntry) => (
    <button key={e.icon + e.name} type="button" onClick={() => onPick(e.icon)} aria-pressed={value === e.icon}
      className={`flex flex-col items-center gap-1 rounded-input px-1 py-2 text-center hover:bg-track ${value === e.icon ? 'bg-track ring-2 ring-text' : ''}`}>
      <span aria-hidden className="text-2xl leading-none">{e.icon}</span>
      <span className="line-clamp-2 text-[11px] leading-tight text-muted">{e.name}</span>
    </button>
  )
  const grid = 'grid grid-cols-4 gap-1 sm:grid-cols-6'
  // Portalled to <body>: the page wrapper's entrance animation makes a stacking context that would trap the sheet
  // under the tab bar.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div aria-hidden className="pk-veil absolute inset-0" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={id}
        className="pk-rise-sheet relative flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-[28px] border border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-card">
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-4">
          <h2 id={id} className="text-lg font-semibold">{label}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full text-xl hover:bg-track">×</button>
        </div>
        <div className="shrink-0 px-5 pt-3">
          <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: food, bensin, listrik, gym…" aria-label="Search icons"
            className="min-h-11 w-full rounded-input border border-border bg-canvas px-4 text-base outline-none focus:border-text" />
        </div>
        {!results ? (
          <div className="flex shrink-0 gap-1.5 overflow-x-auto px-5 py-3 [scrollbar-width:none]" role="tablist" aria-label="Icon groups">
            {[{ key: 'all', label: 'All' }, ...ICON_GROUPS].map((x) => (
              <button key={x.key} type="button" role="tab" aria-selected={group === x.key} onClick={() => setGroup(x.key)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${group === x.key ? 'bg-text text-on-text' : 'bg-track text-muted'}`}>{x.label}</button>
            ))}
          </div>
        ) : <div className="h-3 shrink-0" />}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-5">
          {results ? (results.length ? <div className={grid}>{results.map(cell)}</div> : <p className="px-1 py-6 text-center text-sm text-muted">No icon matches “{q.trim()}”. Try another word.</p>) : (
            <>
              {suggested.length && group === 'all' ? <section className="mb-4"><h3 className="px-1 pb-1 text-xs font-semibold text-muted">Suggested for “{name.trim()}”</h3><div className={grid}>{suggested.map(cell)}</div></section> : null}
              {groups.map((x) => (
                <section key={x.key} className="mb-4"><h3 className="px-1 pb-1 text-xs font-semibold text-muted">{x.label}</h3><div className={grid}>{x.icons.map(cell)}</div></section>
              ))}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
