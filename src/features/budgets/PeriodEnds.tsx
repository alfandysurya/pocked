import { useState } from 'react'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Select, useAction } from '../../ui/forms'
import { formatIdr } from '../../domain/money'
import { today } from '../../data/session'
import { callRpc } from '../../data/sync'
import { can, type Ledger } from '../../data/hooks'
import type { Budget, Carry } from '../../data/types'
import { formatDay } from './parts'
import { entryAction } from './periodEnds'

/** Change one period-end entry on the server, which then recomputes the chain (FR-2.6). */
const setCarryRule = (carryId: string, kind: 'carry' | 'move', toBudgetId: string | null) =>
  callRpc('set_carry_rule', { carry_id: carryId, kind, to_budget_id: toBudgetId })

/** The budget's period-end entries, newest first, with Undo move / Move instead on the latest. */
export function PeriodEnds({ l, b }: { l: Ledger; b: Budget }) {
  const all = l.carries.filter((c) => c.budget_id === b.id)
  const entries = [...all].sort((x, y) => y.period_start.localeCompare(x.period_start)).slice(0, 6)
  const rules = l.inputs.get(b.id)?.rules
  if (!entries.length) return null
  const mayChange = can(l, b.id, 'settings')
  return (
    <Card>
      <h2 className="font-semibold">Period ends</h2>
      <ul className="mt-2 flex flex-col divide-y divide-border text-sm">
        {entries.map((c) => {
          const action = mayChange && rules ? entryAction(all, c, rules, today()) : null
          return <Entry key={c.id} l={l} b={b} c={c} action={action} />
        })}
      </ul>
    </Card>
  )
}

function describe(l: Ledger, c: Carry): string {
  if (c.kind === 'close') return 'closed'
  if (c.kind === 'move') return `moved to ${l.byId.get(c.to_budget_id ?? '')?.name ?? 'another budget'}`
  return c.amount < 0 ? 'overspend carried over' : 'carried over'
}

function Entry({ l, b, c, action }: { l: Ledger; b: Budget; c: Carry; action: ReturnType<typeof entryAction> }) {
  const [picking, setPicking] = useState(false)
  const targets = l.budgets.filter((x) => x.owner_id === b.owner_id && x.id !== b.id && !x.archived_at)
  const [target, setTarget] = useState(targets[0]?.id ?? '')
  const { busy, error, run } = useAction()
  return (
    <li className="flex flex-col gap-2 py-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted">Period from {formatDay(c.period_start)}: {describe(l, c)}</span>
        <span className="amount shrink-0 font-medium">{formatIdr(c.amount)}</span>
      </div>
      {action === 'undo_move' ? (
        <PillButton variant="secondary" className="min-h-10 self-start px-4 text-sm" disabled={busy}
          onClick={() => void run(() => setCarryRule(c.id, 'carry', null).then(() => undefined))}>
          {busy ? 'Undoing…' : 'Undo move'}
        </PillButton>
      ) : null}
      {action === 'move_instead' && !picking ? (
        <PillButton variant="secondary" className="min-h-10 self-start px-4 text-sm" disabled={!targets.length} onClick={() => setPicking(true)}
          title={targets.length ? undefined : 'The owner has no other active budget'}>
          Move instead
        </PillButton>
      ) : null}
      {action === 'move_instead' && picking ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-xs text-muted">Move the {formatIdr(c.amount)} to another budget {b.owner_id === l.me ? 'you own' : 'the owner owns'}:</p>
          <Select aria-label="Move it to" value={target} onChange={(e) => setTarget(e.target.value)} className="w-auto min-w-40 flex-1">
            {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <PillButton className="min-h-11 px-4 text-sm" disabled={busy || !target}
            onClick={() => void run(async () => { await setCarryRule(c.id, 'move', target); setPicking(false) })}>
            {busy ? 'Moving…' : 'Move'}
          </PillButton>
          <PillButton variant="ghost" className="min-h-11 px-4 text-sm" onClick={() => setPicking(false)}>Cancel</PillButton>
        </div>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </li>
  )
}
