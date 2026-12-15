// Budget and category colours from the design palette (PRD: lime, yellow, orange, then their
// lighter tints), plus a small set of budget icons. Rows store the key, so tokens can be tuned.
import type { CSSProperties } from 'react'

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
export function colorCss(key: string | null | undefined, index = 0): string {
  return (COLORS.find((c) => c.key === key) ?? COLORS[((index % COLORS.length) + COLORS.length) % COLORS.length]).css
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

export function IconPicker({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)}
        className={`grid h-11 min-w-11 place-items-center rounded-full border px-3 text-xs font-medium ${value === null ? 'border-text bg-text text-on-text' : 'border-border bg-surface'}`}>
        None
      </button>
      {BUDGET_ICONS.map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`Icon ${i}`} onClick={() => onChange(i)}
          className={`grid h-11 w-11 place-items-center rounded-full border text-xl ${value === i ? 'border-text bg-track' : 'border-border bg-surface'}`}>
          {i}
        </button>
      ))}
    </div>
  )
}
