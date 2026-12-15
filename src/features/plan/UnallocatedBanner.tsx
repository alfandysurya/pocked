import { Link } from 'react-router-dom'
import { formatIdr } from '../../domain/money'
import { today } from '../../data/session'
import type { Ledger } from '../../data/hooks'
import { localPref } from '../../app/localPref'
import { planFor } from './model'

/** The banner the user closed, as "period start|gap". It comes back in a new period or when the gap changes. */
const dismissedPref = localPref<string>('pocked-unallocated-closed', '', (r) => r, (v) => v)

/** Home banner while the current plan period has income and is not allocated to the rupiah (FR-2.10). */
export function UnallocatedBanner({ l }: { l: Ledger }) {
  const plan = planFor(l, today())
  const dismissed = dismissedPref.use()
  const gap = plan.allocation.unallocated
  const key = `${plan.period.start}|${gap}`
  if (!plan.income || gap === 0 || dismissed === key) return null
  const over = gap < 0
  return (
    <div className={`flex items-center gap-1 rounded-card border py-2 pr-2 pl-4 ${over ? 'border-danger/40 bg-danger/10' : 'border-yellow bg-yellow/30'}`}>
      <Link to="/plan" className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2">
        <span>
          <span className={`amount block font-semibold ${over ? 'text-danger-strong' : ''}`}>{over ? `Over-allocated by ${formatIdr(-gap)}` : `Unallocated ${formatIdr(gap)}`}</span>
          <span className="text-sm text-muted">{over ? 'Your budgets add up to more than your income.' : 'Some of your income has no budget yet.'}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold underline">Open plan</span>
      </Link>
      <button type="button" aria-label="Close" title="Close until the amount or period changes" onClick={() => dismissedPref.set(key)}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-xl text-muted hover:bg-black/5 hover:text-text">×</button>
    </div>
  )
}
