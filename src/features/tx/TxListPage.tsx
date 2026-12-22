import { useMemo, useState } from 'react'
import { Card } from '../../ui/Card'
import { Field, PillLink, Segmented, Select, TextInput } from '../../ui/forms'
import { formatIdr } from '../../domain/money'
import { periodAtOffset } from '../../domain/summary'
import { useRemembered } from '../../app/navMemory'
import { today } from '../../data/session'
import { supabaseConfigured } from '../../data/supabase'
import { useLedger } from '../../data/hooks'
import { PeriodChip, TxItem } from '../budgets/parts'
import { SyncStatus } from '../home/HomePage'

type TypeFilter = 'all' | 'expense' | 'topup'

/** Records of one payday period across budgets, with budget, type and note filters (FR-4.3). */
export default function TxListPage() {
  const l = useLedger()
  const [offset, setOffset] = useRemembered('offset', 0)
  const [budget, setBudget] = useRemembered('budget', 'all')
  const [type, setType] = useRemembered<TypeFilter>('type', 'all')
  const [q, setQ] = useRemembered('q', '')
  const [day] = useState(today)

  const view = useMemo(() => {
    if (!l) return null
    const chosen = l.budgets.filter((b) => (budget === 'all' ? !b.archived_at : b.id === budget))
    // Each budget contributes its own period at this offset
    const periods = new Map(chosen.flatMap((b) => {
      const input = l.inputs.get(b.id)
      return input ? [[b.id, periodAtOffset(day, input.rules, offset)] as const] : []
    }))
    const needle = q.trim().toLowerCase()
    const txs = l.transactions.filter((t) => {
      const p = periods.get(t.budget_id)
      if (!p || t.date < p.start || t.date > p.end) return false
      if (type === 'expense' && t.type !== 'expense' && t.type !== 'transfer_out') return false
      if (type === 'topup' && t.type !== 'topup' && t.type !== 'transfer_in') return false
      if (needle) {
        const cat = l.categories.find((c) => c.id === t.category_id)?.name ?? ''
        if (!`${t.note ?? ''} ${cat}`.toLowerCase().includes(needle)) return false
      }
      return true
    }).sort((x, y) => y.date.localeCompare(x.date) || (y.created_at ?? '').localeCompare(x.created_at ?? ''))
    const ps = [...periods.values()]
    const start = ps.map((p) => p.start).sort()[0]
    const end = ps.map((p) => p.end).sort().at(-1)
    const differ = new Set(ps.map((p) => p.start)).size > 1
    const spent = txs.filter((t) => t.type === 'expense').reduce((n, t) => n + t.amount, 0)
    const topups = txs.filter((t) => t.type === 'topup').reduce((n, t) => n + t.amount, 0)
    return { txs, start, end, differ, spent, topups }
  }, [l, budget, type, q, offset, day])

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Expenses</h1>
        <SyncStatus />
      </header>
      {!supabaseConfigured ? <Card><p className="text-sm text-muted">Sign-in is not configured, so there is nothing to show.</p></Card> : null}
      {l && view ? (
        <>
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <button type="button" aria-label="Previous period" onClick={() => setOffset(offset - 1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-track">‹</button>
              {view.start && view.end ? <PeriodChip start={view.start} end={view.end} note={view.differ ? 'budget periods differ' : offset === 0 ? 'now' : undefined} /> : <span className="text-sm text-muted">No budgets</span>}
              <button type="button" aria-label="Next period" disabled={offset >= 0} onClick={() => setOffset(offset + 1)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-track disabled:opacity-30">›</button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-muted">Spent</p><p className="amount font-medium text-danger-strong">{formatIdr(view.spent)}</p></div>
              <div><p className="text-muted">Top-ups</p><p className="amount font-medium text-lime-strong">{formatIdr(view.topups)}</p></div>
            </div>
            <Segmented label="Type" value={type} onChange={setType} options={[{ value: 'all', label: 'All' }, { value: 'expense', label: 'Expenses' }, { value: 'topup', label: 'Top-ups' }]} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Budget">
                {(id) => (
                  <Select id={id} value={budget} onChange={(e) => setBudget(e.target.value)}>
                    <option value="all">All active budgets</option>
                    {l.budgets.map((b) => <option key={b.id} value={b.id}>{b.name}{b.archived_at ? ' (archived)' : ''}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Search notes and categories">{(id) => <TextInput id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} />}</Field>
            </div>
          </Card>
          <Card>
            {view.txs.length ? (
              <ul className="divide-y divide-border">{view.txs.map((t) => <li key={t.id}><TxItem l={l} t={t} /></li>)}</ul>
            ) : (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted">Nothing here for this period.</p>
                <PillLink to="/tx/new?type=expense" variant="primary">Add expense</PillLink>
              </div>
            )}
          </Card>
        </>
      ) : supabaseConfigured ? <p className="text-muted">Loading…</p> : null}
    </div>
  )
}
