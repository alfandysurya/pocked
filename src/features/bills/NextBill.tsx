import { Link } from 'react-router-dom'
import { formatIdr } from '../../domain/money'
import type { Ymd } from '../../domain/period'
import type { Ledger } from '../../data/hooks'
import { nextCharges, toEnter, whenLabel } from './model'
import { SubIcon } from './SubIcon'

/** One line on Home: what is charged next, or what still needs its amount. Opens the calendar. */
export function NextBill({ l, day }: { l: Ledger; day: Ymd }) {
  const waiting = toEnter(l, day)
  const c = waiting[0] ?? nextCharges(l, day)[0]
  const title = c ? c.sub.name : 'Subscriptions'
  const text = !c ? 'See what you pay for and when'
    : c.enter ? (waiting.length > 1 ? `Enter the amount, and ${waiting.length - 1} more` : 'Enter the amount')
      : `${whenLabel(c.date, day)} · ${c.sub.varies ? 'about ' : ''}${formatIdr(c.amount)}`
  return (
    <Link to="/bills" aria-label={`Bills: ${title}, ${text}`} className={`pk-press flex items-center gap-3 rounded-card border p-3 pr-4 ${c?.enter ? 'border-orange/60 bg-orange/10' : 'border-border bg-surface hover:border-text/30'}`}>
      <SubIcon icon={c ? c.sub.icon : '📅'} name={title} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="amount block truncate text-xs text-muted">{text}</span>
      </span>
      <span aria-hidden className="text-muted">›</span>
    </Link>
  )
}
