// Budget and category colours from the design palette (PRD: lime, yellow, orange, then their
// lighter tints), plus a small set of budget icons. Rows store the key, so tokens can be tuned.
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from './Sheet'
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

/** A colour picked on the wheel is stored as its hex value ("#3fa9f5") instead of a palette key. */
export const isHex = (v: string | null | undefined): v is string => !!v && /^#[0-9a-f]{6}$/i.test(v)

/** CSS colour for a stored key; without one, colours rotate through the palette by position. */
const colorOf = (key: string | null | undefined, index: number): { key: string; css: string } =>
  key && isHex(key) ? { key, css: key }
    : COLORS.find((c) => c.key === key) ?? COLORS[((index % COLORS.length) + COLORS.length) % COLORS.length]

/** Text colour that reads on a picked colour: dark ink on light colours, white on dark ones. */
export function textOn(color: string | null | undefined): string | undefined {
  if (!isHex(color)) return undefined
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.22 ? '#161614' : '#ffffff'
}

export function colorCss(key: string | null | undefined, index = 0): string {
  return colorOf(key, index).css
}

export function colorKey(key: string | null | undefined, index = 0): string {
  return colorOf(key, index).key
}

export const BUDGET_ICONS = ['🛒', '🍜', '🏠', '💡', '🚗', '🎓', '💊', '👶', '🐾', '🎁', '✈️', '🎉', '📱', '☕', '🐷', '💰'] as const

/** Round badge: the budget's icon on its colour, or its first letter. */
export function BudgetIcon({ icon, color, name, index = 0, size = 40 }: { icon: string | null; color: string | null; name: string; index?: number; size?: number }) {
  const style: CSSProperties = { background: colorCss(color, index), color: textOn(color), width: size, height: size, fontSize: size * 0.48 }
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-semibold text-ink" style={style}>
      {icon || name.trim().slice(0, 1).toUpperCase() || '·'}
    </span>
  )
}

export function ColorDot({ color, index = 0, className = '' }: { color: string | null | undefined; index?: number; className?: string }) {
  return <span aria-hidden className={`inline-block h-3 w-3 shrink-0 rounded-full border border-black/10 ${className}`} style={{ background: colorCss(color, index) }} />
}

/** Radio swatches for the palette, plus a colour wheel for any other colour. */
export function ColorPicker({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string) => void }) {
  const [wheel, setWheel] = useState(false)
  const custom = isHex(value)
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {COLORS.map((c) => (
        <button key={c.key} type="button" role="radio" aria-checked={value === c.key} aria-label={c.label} title={c.label}
          onClick={() => onChange(c.key)}
          className={`grid h-11 w-11 place-items-center rounded-full border-2 ${value === c.key ? 'border-text' : 'border-transparent'}`}>
          <span className="h-8 w-8 rounded-full border border-black/10" style={{ background: c.css }} />
        </button>
      ))}
      <button type="button" role="radio" aria-checked={custom} aria-label="Any colour" title="Any colour" aria-haspopup="dialog"
        onClick={() => setWheel(true)}
        className={`grid h-11 w-11 place-items-center rounded-full border-2 ${custom ? 'border-text' : 'border-transparent'}`}>
        <span className="grid h-8 w-8 place-items-center rounded-full" style={{ background: WHEEL_BG }}>
          {custom ? <span className="h-4 w-4 rounded-full border-2 border-white" style={{ background: value }} /> : null}
        </span>
      </button>
      {wheel ? <WheelSheet value={custom ? value : null} onClose={() => setWheel(false)} onPick={(v) => { onChange(v); setWheel(false) }} /> : null}
    </div>
  )
}

const WHEEL_BG = 'radial-gradient(circle closest-side, #fff, rgb(255 255 255 / 0) 100%), conic-gradient(hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))'

type Hsl = { h: number; s: number; l: number }

export function hslToHex({ h, s, l }: Hsl): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(c * 255).toString(16).padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: Math.round((h * 60 + 360) % 360), s: Math.round(s * 100), l: Math.round(l * 100) }
}

/** Sheet with a hue/saturation wheel and a shade slider; the preview shows the colour on an icon badge. */
function WheelSheet({ value, onPick, onClose }: { value: string | null; onPick: (hex: string) => void; onClose: () => void }) {
  const [hsl, setHsl] = useState<Hsl>(() => (value ? hexToHsl(value) : { h: 200, s: 70, l: 55 }))
  const [text, setText] = useState<string | null>(null)
  const wheel = useRef<HTMLDivElement>(null)
  const hex = hslToHex(hsl)
  const shadeId = useId()
  const hexId = useId()
  const pick = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = wheel.current?.getBoundingClientRect()
    if (!box) return
    const dx = e.clientX - (box.left + box.width / 2), dy = e.clientY - (box.top + box.height / 2)
    const h = Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360)
    const sat = Math.round(Math.min(1, Math.hypot(dx, dy) / (box.width / 2)) * 100)
    setHsl((c) => ({ ...c, h, s: sat })); setText(null)
  }
  // Marker: angle from the top, clockwise; distance from the centre = saturation
  const rad = (hsl.h * Math.PI) / 180
  const mx = 50 + Math.sin(rad) * hsl.s / 2, my = 50 - Math.cos(rad) * hsl.s / 2
  return (
    <Sheet title="Pick a colour" onClose={onClose}>
      <div className="flex flex-col items-center gap-5 rounded-card border border-border bg-surface p-5">
        <div ref={wheel} role="presentation" className="relative aspect-square w-full max-w-64 touch-none rounded-full"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e) }}
          onPointerMove={(e) => { if (e.buttons) pick(e) }}>
          <span aria-hidden className="absolute inset-0 rounded-full border border-black/10" style={{ background: WHEEL_BG, filter: `brightness(${Math.min(1.15, 0.45 + hsl.l / 100)})` }} />
          <span aria-hidden className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-md"
            style={{ left: `${mx}%`, top: `${my}%`, background: hex }} />
        </div>
        <label htmlFor={shadeId} className="flex w-full flex-col gap-2 text-sm font-medium">
          Shade
          <input id={shadeId} type="range" min={20} max={85} value={hsl.l} onChange={(e) => { setHsl((c) => ({ ...c, l: Number(e.target.value) })); setText(null) }}
            className="pk-shade h-3 w-full cursor-pointer rounded-full"
            style={{ background: `linear-gradient(to right, ${hslToHex({ ...hsl, l: 20 })}, ${hslToHex({ ...hsl, l: 52 })}, ${hslToHex({ ...hsl, l: 85 })})` }} />
        </label>
        <div className="flex w-full items-center gap-3">
          <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-xl font-semibold" style={{ background: hex, color: textOn(hex) }}>A</span>
          <label htmlFor={hexId} className="sr-only">Hex colour</label>
          <input id={hexId} value={text ?? hex} spellCheck={false} autoCapitalize="off"
            onChange={(e) => { const v = e.target.value.trim(); setText(v); if (isHex(v)) setHsl(hexToHsl(v.toLowerCase())) }}
            className="amount h-11 min-w-0 flex-1 rounded-full border border-border bg-canvas px-4 font-medium uppercase" />
        </div>
      </div>
      <button type="button" onClick={() => onPick(hex)} className="pk-press h-12 rounded-full bg-text font-semibold text-on-text">Use this colour</button>
    </Sheet>
  )
}

/** Icon choice for a budget or category: None, the current icon and icons that suit the name, plus "More icons",
 *  which opens a searchable catalogue grouped by theme with a name under each icon. */
export function IconPicker({ label, value, onChange, name = '', none = true }: { label: string; value: string | null; onChange: (v: string | null) => void; name?: string; none?: boolean }) {
  const [open, setOpen] = useState(false)
  const suggested = suggestIcons(name, 6).map((e) => e.icon)
  const quick = [...new Set([...(value ? [value] : []), ...suggested, ...BUDGET_ICONS])].slice(0, 10)
  const chip = (on: boolean) => `grid h-11 w-11 place-items-center rounded-full border text-xl ${on ? 'border-text bg-track' : 'border-border bg-surface'}`
  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {none ? (
          <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)}
            className={`grid h-11 min-w-11 place-items-center rounded-full border px-3 text-xs font-medium ${value === null ? 'border-text bg-text text-on-text' : 'border-border bg-surface'}`}>
            None
          </button>
        ) : null}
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
