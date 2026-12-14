import { Link } from 'react-router-dom'
import { formatIdr } from '../../domain/money'
import { today } from '../../data/session'
import type { Ledger } from '../../data/hooks'
import { planFor } from './model'

/** Home banner while the current plan period has income and is not allocated to the rupiah (FR-2.10). */
export function UnallocatedBanner({ l }: { l: Ledger }) {
  const plan = planFor(l, today())
  const gap = plan.allocation.unallocated
  if (!plan.income || gap === 0) return null
  const over = gap < 0
  return (
    <Link to="/plan" className={`flex items-center justify-between gap-3 rounded-card border p-4 ${over ? 'border-danger/40 bg-danger/10' : 'border-yellow bg-yellow/30'}`}>
      <span>
        <span className={`amount block font-semibold ${over ? 'text-danger-strong' : ''}`}>{over ? `Over-allocated by ${formatIdr(-gap)}` : `Unallocated ${formatIdr(gap)}`}</span>
        <span className="text-sm text-muted">{over ? 'Your budgets add up to more than your income.' : 'Some of your income has no budget yet.'}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold underline">Open plan</span>
    </Link>
  )
}
