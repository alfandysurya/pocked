import { Link } from 'react-router-dom'
import { formatIdr } from '../../domain/money'
import { today } from '../../data/session'
import type { Ledger } from '../../data/hooks'
import { localPref } from '../../app/localPref'
import { planFor } from './model'
import { useIncomeMask } from '../../ui/hideIncome'

/** The banner the user closed, as "period start|gap". It comes back in a new period or when the gap changes. */
const dismissedPref = localPref<string>('pocked-unallocated-closed', '', (r) => r, (v) => v)

/** Home banner while the current plan period has income and is not allocated to the rupiah (FR-2.10). */
export function UnallocatedBanner({ l }: { l: Ledger }) {
  const plan = planFor(l, today())
  const dismissed = dismissedPref.use()
  const gap = plan.allocation.unallocated
  const mask = useIncomeMask()
  const key = `${plan.period.start}|${gap}`
  if (!plan.income || gap === 0 || dismissed === key) return null
  const over = gap < 0
  return (
    <div className={`relative rounded-card border ${over ? 'border-danger/40 bg-danger/10' : 'border-yellow bg-yellow/30'}`}>
      <Link to="/plan" className="flex min-w-0 items-center justify-between gap-3 rounded-card p-4 pr-14">
        <span>
          <span className={`amount block font-semibold ${over ? 'text-danger-strong' : ''}`}>{over ? `Over-allocated by ${mask(formatIdr(-gap))}` : `Unallocated ${mask(formatIdr(gap))}`}</span>
          <span className="text-sm text-muted">{over ? 'Your budgets add up to more than your income.' : 'Some of your income has no budget yet.'}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold underline">Open plan</span>
      </Link>
      <button type="button" aria-label="Close" title="Close until the amount or period changes" onClick={() => dismissedPref.set(key)}
        className="pk-press absolute top-2 right-2 grid h-9 w-9 place-items-center rounded-full bg-text/10 text-text hover:bg-text/20">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  )
}
