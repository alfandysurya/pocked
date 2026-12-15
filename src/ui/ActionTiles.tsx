import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export type Tile = { to: string; label: string; icon: ReactNode; tone?: 'danger' | 'lime' | 'yellow' | 'plain' }

const glyph = (d: string) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
)
export const TILE_ICONS = {
  // Same arrows and colours as the + menu: money out goes up (red), money in comes down (green).
  expense: glyph('M12 19V5M6 11l6-6 6 6'),
  topup: glyph('M12 5v14M6 13l6 6 6-6'),
  move: glyph('M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4'),
  edit: glyph('M4 20h4L19 9l-4-4L4 16zM14 6l4 4'),
  save: glyph('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01'),
  members: glyph('M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-1a4 4 0 0 0-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8'),
}

const TONES = { danger: 'bg-danger text-white', lime: 'bg-lime text-ink', yellow: 'bg-yellow text-ink', plain: 'bg-track text-text' }

/** A row of round icon buttons with a label under each, like a banking app's quick actions. */
export function ActionTiles({ tiles, bare = false, label = 'Budget actions' }: { tiles: Tile[]; bare?: boolean; label?: string }) {
  return (
    <nav aria-label={label} className={`grid gap-1 ${bare ? '' : 'rounded-card border border-border bg-surface p-3'}`} style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
      {tiles.map((t) => (
        <Link key={t.label} to={t.to} className="pk-press group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl py-1.5 text-center">
          <span className={`grid h-12 w-12 place-items-center rounded-full transition-transform group-active:scale-95 ${TONES[t.tone ?? 'plain']}`}>{t.icon}</span>
          <span className="w-full truncate text-xs font-medium">{t.label}</span>
        </Link>
      ))}
    </nav>
  )
}
