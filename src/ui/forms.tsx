import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Link } from 'react-router-dom'
import { useGoBack } from '../app/navMemory'
import { formatIdr, parseIdr } from '../domain/money'

export const inputClass = 'min-h-12 w-full rounded-input border border-border bg-surface px-4 text-base focus:border-text focus:outline-none disabled:text-muted'

/** Label above a control, optional hint below. The child receives the id. */
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children(id)}
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  )
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ''}`} />
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputClass} appearance-none bg-[length:16px] ${props.className ?? ''}`}>{children}</select>
}

/** Rupiah input: accepts "1.250.000", "1,25jt", "500rb"; shows the parsed amount below. */
export function AmountInput({ id, value, onChange, autoFocus }: { id: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const parsed = parseIdr(value)
  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-semibold text-muted">Rp</span>
        <input id={id} inputMode="decimal" autoComplete="off" autoFocus={autoFocus} value={value} placeholder="0"
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} amount pl-12 text-2xl font-semibold`} />
      </div>
      <p className="amount text-xs text-muted" aria-live="polite">
        {value.trim() === '' ? 'Type 50000, 50.000, 50rb or 1,25jt' : parsed === null ? 'Not a valid amount' : formatIdr(parsed)}
      </p>
    </div>
  )
}

/** Two to four mutually exclusive options as pills. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-track p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`min-h-10 rounded-full px-3 text-sm font-semibold ${value === o.value ? 'bg-text text-on-text' : 'text-muted'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Chips to pick one item from a list; an option may carry an icon or a colour dot (CSS colour). Past 8 options a
 *  search box filters them by name (the chosen one always stays). */
export function ChipPicker<T extends string>({ label, value, options, onChange, after }: { label: string; value: T | null; options: { value: T; label: string; color?: string; icon?: string | null }[]; onChange: (v: T) => void; after?: ReactNode }) {
  const [q, setQ] = useState('')
  const term = q.trim().toLowerCase()
  const shown = term ? options.filter((o) => o.value === value || o.label.toLowerCase().includes(term)) : options
  return (
    <div className="flex flex-col gap-2">
    {options.length > 8 ? (
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}`} aria-label={`Search ${label.toLowerCase()}`}
        className="min-h-10 w-full rounded-full border border-border bg-surface px-4 text-sm outline-none focus:border-text" />
    ) : null}
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {shown.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium ${value === o.value ? 'border-text bg-text text-on-text' : 'border-border bg-surface'}`}>
          {o.icon ? <span aria-hidden className="text-base leading-none">{o.icon}</span>
            : o.color ? <span aria-hidden className="h-3 w-3 shrink-0 rounded-full border border-black/10" style={{ background: o.color }} /> : null}
          {o.label}
        </button>
      ))}
      {after}
      {term && shown.length === (value ? 1 : 0) ? <p className="text-sm text-muted">No {label.toLowerCase()} matches “{q.trim()}”.</p> : null}
    </div>
    </div>
  )
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <label htmlFor={id} className="flex flex-col">
        <span className="text-sm font-medium">{label}</span>
        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${checked ? 'bg-lime-strong' : 'bg-border'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-6' : 'left-1'}`} />
      </button>
    </div>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="rounded-input border border-danger/30 bg-danger/10 p-3 text-sm font-medium text-danger-strong">{children}</p>
}

/** The save button of a long form, with its error: it stays on screen (above the tab bar on phones) while the form
 *  scrolls under it. Put it last in the form. The pointer-events rules keep the faded area around it from blocking taps. */
export function SaveBar({ error, children }: { error?: ReactNode; children: ReactNode }) {
  return (
    <div className="pk-savebar pointer-events-none sticky bottom-0 z-20 -mx-4 flex flex-col gap-2 px-4 pt-6 *:pointer-events-auto">
      {error ? <div className="rounded-input bg-surface"><ErrorText>{error}</ErrorText></div> : null}
      {children}
    </div>
  )
}

/** Title with a back button; sheets are routes, so back goes to the previous screen. */
export function PageHeader({ title, back = true, action }: { title: string; back?: boolean; action?: ReactNode }) {
  const goBack = useGoBack()
  return (
    <header className="flex items-center gap-2">
      {back ? (
        <button type="button" aria-label="Back" onClick={goBack}
          className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-track">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
        </button>
      ) : null}
      <h1 className="min-w-0 flex-1 truncate text-2xl font-semibold">{title}</h1>
      {action}
    </header>
  )
}

export function PillLink({ to, children, variant = 'secondary' }: { to: string; children: ReactNode; variant?: 'primary' | 'secondary' }) {
  return (
    <Link to={to} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold ${variant === 'primary' ? 'bg-text text-on-text' : 'border border-border bg-surface'}`}>
      {children}
    </Link>
  )
}

/** Runs an async action with busy and error state. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return { busy, error, setError, run }
}
