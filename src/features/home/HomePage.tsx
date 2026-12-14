import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { ProgressBar } from '../../ui/ProgressBar'
import { formatIdr } from '../../domain/money'
import { periodFor } from '../../domain/period'
import { formatRange } from '../../domain/dates'

export default function HomePage() {
  // Placeholder period until budgets exist (M1): payday 25, moved to Friday
  const [today] = useState(() => new Date().toLocaleDateString('en-CA'))
  const period = periodFor(today, [{ effectiveFrom: '2000-01-01', paydayDay: 25, toFriday: true }])
  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Home</h1>
      </header>

      <Card>
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm text-muted">Remaining this period</p>
          <span className="rounded-full border border-border px-3 py-1 text-xs font-medium">{formatRange(period.start, period.end)}</span>
        </div>
        <p className="amount mt-2 text-4xl font-semibold">{formatIdr(0)}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-muted">Top-ups</p><p className="amount font-medium text-lime-strong">{formatIdr(0)}</p></div>
          <div><p className="text-muted">Spent</p><p className="amount font-medium">{formatIdr(0)}</p></div>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">No budgets yet</h2>
        <p className="text-sm text-muted">
          A budget is a pocket of money that refills every payday. Creating budgets arrives in the next update (M1).
        </p>
        <ProgressBar value={0} max={1} label="Example budget, nothing spent" />
        <Link to="/settings" className="text-sm font-medium underline">Check your account</Link>
      </Card>
    </div>
  )
}
