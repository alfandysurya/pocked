import { useEffect, useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Floating card above the bottom edge on phones (a gap all round, like the tab bar), centred dialog on wide screens. Portalled to <body> so page animations can't trap it
 *  under the tab bar. The body has the canvas colour, so cards inside it stand out. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    // Lock the page under the sheet. iOS Safari ignores overflow:hidden for touch scrolling, and a page that
    // scrolls behind a fixed sheet lets Safari move its toolbar and shift the sheet off the bottom, so pin the body.
    const body = document.body
    const y = window.scrollY
    const prev = body.style.cssText
    Object.assign(body.style, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' })
    return () => { window.removeEventListener('keydown', onKey); body.style.cssText = prev; window.scrollTo(0, y) }
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:items-center sm:p-6">
      <div aria-hidden className="pk-veil absolute inset-0" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={id}
        className="pk-rise-sheet relative flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border border-border bg-canvas shadow-2xl sm:rounded-card">
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-4 pb-2">
          <h2 id={id} className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full text-xl hover:bg-track">×</button>
        </div>
        <div className="flex flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-5">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
