import { localPref } from '../app/localPref'

/** Income amounts are hidden (Rp ••••••) until shown; the choice is kept on this device. */
export const hideIncomePref = localPref<boolean>('pocked-hide-income', true, (r) => r !== 'false', (v) => String(v))

export const MASK = 'Rp ••••••'

/** Returns a function that masks an income-revealing amount while income is hidden. */
export function useIncomeMask(): (text: string) => string {
  const hidden = hideIncomePref.use()
  return (text) => (hidden ? MASK : text)
}

/** Eye button that shows or hides income amounts everywhere. */
export function IncomeEye({ className = '' }: { className?: string }) {
  const hidden = hideIncomePref.use()
  return (
    <button type="button" aria-pressed={!hidden} aria-label={hidden ? 'Show income' : 'Hide income'} title={hidden ? 'Show income' : 'Hide income'}
      onClick={() => hideIncomePref.set(!hidden)}
      className={`pk-press grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:bg-track hover:text-text ${className}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
        {hidden ? <path d="M3 3l18 18" /> : null}
      </svg>
    </button>
  )
}
