import { useEffect, useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Bottom sheet on phones, centred dialog on wide screens. Portalled to <body> so page animations can't trap it
 *  under the tab bar. The body has the canvas colour, so cards inside it stand out. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const html = document.documentElement; const prev = html.style.overflow; html.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); html.style.overflow = prev }
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div aria-hidden className="pk-veil absolute inset-0" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={id}
        className="pk-rise-sheet relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border border-border bg-canvas pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-card">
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
