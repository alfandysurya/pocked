// Small sync pieces shared by Home and the Expenses list: pending count and the conflicts banner.
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Conflict } from '../../data/db'
import { Card } from '../../ui/Card'

/** Number of local changes still waiting in the outbox. */
export function usePendingCount(): number {
  return useLiveQuery(() => db.outbox.count(), []) ?? 0
}

/** Rejected writes waiting for the person, oldest first. */
export function useConflicts(): Conflict[] | undefined {
  return useLiveQuery(() => db.conflicts.toArray(), [])
}

/** Budgets refused at the cap ("not saved: at limit"), by id. */
export function heldBudgets(cs: Conflict[]): Map<string, string> {
  return new Map(cs.filter((c) => c.reason === 'budget_cap' && c.table === 'budgets').map((c) => [String(c.row.id), String(c.row.name ?? c.budget_name ?? 'A budget')]))
}

/** Home banner linking to /conflicts while any change could not be saved. */
export function ConflictBanner() {
  const cs = useConflicts()
  if (!cs?.length) return null
  const held = heldBudgets(cs)
  const others = cs.filter((c) => c.reason !== 'budget_cap').length
  return (
    <Card className="flex items-start justify-between gap-3 border-orange/60 bg-orange/10">
      <div className="flex flex-col gap-1 text-sm">
        {[...held.values()].map((name) => <p key={name}><b>{name}</b> is not saved: you are at the 10-budget limit.</p>)}
        {others ? <p>{others} change{others === 1 ? '' : 's'} could not be saved. Decide what happens to {others === 1 ? 'it' : 'them'}.</p> : null}
      </div>
      <Link to="/conflicts" className="shrink-0 text-sm font-medium underline">Review</Link>
    </Card>
  )
}
