import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type MenuItem = { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean }

/** A ⋯ button that opens a small menu next to it. Portalled to <body> so it sits above the tab bar and page animations. */
export function RowMenu({ label, items, disabled }: { label: string; items: MenuItem[]; disabled?: boolean }) {
  const [pos, setPos] = useState<CSSProperties | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = (focus = true) => { setPos(null); if (focus) btn.current?.focus() }
  const open = () => {
    const r = btn.current!.getBoundingClientRect()
    const right = Math.max(12, innerWidth - r.right)
    // Open upwards when the row is near the bottom, so the menu never hides under the tab bar.
    setPos(innerHeight - r.bottom > 300 ? { top: r.bottom + 4, right, transformOrigin: 'top right' } : { bottom: innerHeight - r.top + 4, right, transformOrigin: 'bottom right' })
  }
  useEffect(() => {
    if (!pos) return
    menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
    const shut = () => setPos(null)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const els = [...(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])]
        const i = els.indexOf(document.activeElement as HTMLElement)
        els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus()
      }
    }
    addEventListener('scroll', shut, true)
    addEventListener('resize', shut)
    addEventListener('keydown', key)
    return () => { removeEventListener('scroll', shut, true); removeEventListener('resize', shut); removeEventListener('keydown', key) }
  }, [pos])
  return (
    <>
      <button ref={btn} type="button" disabled={disabled} aria-haspopup="menu" aria-expanded={!!pos} aria-label={`More actions for ${label}`}
        onClick={() => (pos ? close() : open())}
        className="grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-track hover:text-text disabled:opacity-30">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </button>
      {pos ? createPortal(
        <>
          <div aria-hidden className="fixed inset-0 z-[60]" onClick={() => close(false)} />
          <div ref={menu} role="menu" aria-label={`Actions for ${label}`} style={pos}
            className="pk-pop fixed z-[61] flex min-w-48 flex-col rounded-card border border-border bg-surface p-1.5 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.35)]">
            {items.map((it) => (
              <button key={it.label} type="button" role="menuitem" onClick={() => { close(false); it.onSelect() }}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-medium hover:bg-track focus-visible:bg-track focus-visible:outline-none ${it.danger ? 'text-danger-strong' : ''}`}>
                {it.icon ? <span aria-hidden className="grid w-5 place-items-center text-muted">{it.icon}</span> : null}
                {it.label}
              </button>
            ))}
          </div>
        </>, document.body) : null}
    </>
  )
}
