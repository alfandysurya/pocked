// Short messages at the bottom of the screen, with an optional action such as Undo (FR-4.5).
// Call toast() from anywhere; <Toaster /> is rendered once in App.
import { create } from 'zustand'

type Action = { label: string; run: () => unknown }
export type ToastItem = { id: number; message: string; action?: Action }

type ToastState = { toasts: ToastItem[] }
export const useToasts = create<ToastState>(() => ({ toasts: [] }))

let next = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()

export function dismissToast(id: number) {
  clearTimeout(timers.get(id))
  timers.delete(id)
  useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}

/** Shows a message for `ms` (5 s by default). Returns its id. */
export function toast(message: string, opts: { action?: Action; ms?: number } = {}): number {
  const id = next++
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, action: opts.action }] }))
  timers.set(id, setTimeout(() => dismissToast(id), opts.ms ?? 5000))
  return id
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts)
  return (
    <div role="status" aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+9.25rem)] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-8">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex w-full max-w-sm items-center justify-between gap-3 rounded-full bg-text py-2 pr-2 pl-5 text-sm text-on-text shadow-lg">
          <span className="min-w-0">{t.message}</span>
          {t.action ? (
            <button type="button" className="min-h-10 shrink-0 rounded-full bg-lime px-4 font-semibold text-ink"
              onClick={() => { dismissToast(t.id); void t.action?.run() }}>
              {t.action.label}
            </button>
          ) : (
            <button type="button" aria-label="Dismiss" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-on-text/70 hover:text-on-text" onClick={() => dismissToast(t.id)}>×</button>
          )}
        </div>
      ))}
    </div>
  )
}
