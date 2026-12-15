import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'

type Drag = { id: string; from: number; to: number; dy: number }
type Gesture = { id: string; from: number; startY: number; startScroll: number; y: number; to: number; mids: number[]; top: number; height: number; raf: number }

/**
 * Drag-to-reorder for a vertical list. Rows are dragged by a handle (pointer or touch); the other rows slide
 * out of the way, and the page scrolls when the finger nears the top or the tab bar. Arrow keys on the handle
 * move a row one place. `onMove(from, to)` saves the new order; until the saved list comes back, the dropped
 * order is held so the row does not jump back.
 */
export function useDragSort<T extends { id: string }>(items: T[], onMove: (from: number, to: number, list: T[]) => void) {
  const [held, setHeld] = useState<string[] | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const rows = useRef(new Map<string, HTMLElement>())
  const g = useRef<Gesture | null>(null)
  const ids = items.map((i) => i.id).join()

  useEffect(() => {
    if (!held) return
    const t = setTimeout(() => setHeld(null), held.join() === ids ? 0 : 4000)
    return () => clearTimeout(t)
  }, [held, ids])
  useEffect(() => () => cancelAnimationFrame(g.current?.raf ?? 0), [])

  const byId = new Map(items.map((i) => [i.id, i]))
  const list = held ? [...held.flatMap((id) => byId.get(id) ?? []), ...items.filter((i) => !held.includes(i.id))] : items

  const commit = (from: number, to: number) => {
    if (from === to || to < 0 || to >= list.length) return
    const next = list.map((i) => i.id)
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    setHeld(next)
    onMove(from, to, list)
  }

  const tick = () => {
    const s = g.current
    if (!s) return
    const edge = s.y < 90 ? -1 : s.y > innerHeight - 170 ? 1 : 0
    if (edge) scrollBy(0, edge * 8)
    const dy = s.y + scrollY - (s.startY + s.startScroll)
    const centre = s.top + s.height / 2 + dy
    const to = s.mids.filter((m, k) => k !== s.from && m < centre).length
    s.to = to
    setDrag({ id: s.id, from: s.from, to, dy })
    s.raf = requestAnimationFrame(tick)
  }

  const end = (save: boolean) => {
    const s = g.current
    if (!s) return
    cancelAnimationFrame(s.raf)
    g.current = null
    setDrag(null)
    if (save) commit(s.from, s.to)
  }

  const handleProps = (id: string, label: string) => ({
    'aria-label': `Reorder ${label}. Drag, or use the arrow keys.`,
    style: { touchAction: 'none', cursor: drag?.id === id ? 'grabbing' : 'grab' } satisfies CSSProperties,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || g.current) return
      const from = list.findIndex((i) => i.id === id)
      const rects = list.map((i) => rows.current.get(i.id)?.getBoundingClientRect())
      if (from < 0 || rects.some((r) => !r)) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      const page = (r: DOMRect) => r.top + scrollY
      g.current = {
        id, from, to: from, startY: e.clientY, startScroll: scrollY, y: e.clientY,
        mids: rects.map((r) => page(r!) + r!.height / 2), top: page(rects[from]!), height: rects[from]!.height, raf: 0,
      }
      navigator.vibrate?.(8)
      tick()
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => { if (g.current) g.current.y = e.clientY },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const from = list.findIndex((i) => i.id === id)
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        commit(from, from + (e.key === 'ArrowUp' ? -1 : 1))
      }
    },
  })

  const rowProps = (id: string, index: number) => {
    let style: CSSProperties | undefined
    if (drag) {
      const h = g.current?.height ?? 0
      if (id === drag.id) style = { transform: `translateY(${drag.dy}px) scale(1.02)`, zIndex: 10, position: 'relative', transition: 'box-shadow 150ms' }
      else {
        const shift = drag.from < drag.to && index > drag.from && index <= drag.to ? -h : drag.to < drag.from && index >= drag.to && index < drag.from ? h : 0
        style = { transform: `translateY(${shift}px)`, transition: 'transform 220ms var(--ease-out-soft)' }
      }
    }
    return {
      ref: (el: HTMLElement | null) => { if (el) rows.current.set(id, el); else rows.current.delete(id) },
      style,
      'data-dragging': drag?.id === id || undefined,
    }
  }

  return { list, handleProps, rowProps, dragging: !!drag }
}
