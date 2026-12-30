import { useCallback, useState } from 'react'
import { Sheet } from '../../ui/Sheet'
import { ActionTiles, TILE_ICONS } from '../../ui/ActionTiles'
import { GoalCard, isGoal } from '../goals/GoalParts'
import { currentPeriod, PaydayCard } from '../settings/PaydayCard'
import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { Logo } from '../../ui/Logo'
import { Avatar } from '../../ui/Avatar'
import { moveEnded } from '../budgets/actions'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, PillLink, Select, useAction } from '../../ui/forms'
import { formatIdr } from '../../domain/money'
import { summarise, summariseOffset, type PeriodSummary } from '../../domain/summary'
import { useRemembered } from '../../app/navMemory'
import { today } from '../../data/session'
import { supabaseConfigured } from '../../data/supabase'
import { useLedger, type Ledger } from '../../data/hooks'
import { push, stamp, syncNow } from '../../data/sync'
import { useSession } from '../../data/session'
import type { Notice } from '../../data/types'
import { BudgetCard, PeriodChip } from '../budgets/parts'
import { AnimatedAmount } from '../../ui/AnimatedAmount'
import { ConflictBanner, usePendingCount } from '../sync/SyncParts'
import { OFFLINE_REASON, useOnline } from '../../ui/useOnline'
import { InviteCards } from '../members/InviteCards'
import { NextBill } from '../bills/NextBill'
import { UnallocatedBanner } from '../plan/UnallocatedBanner'

export default function HomePage() {
  const l = useLedger()
  return (
    <div className="pk-stagger flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        {/* Phones show the Pockéd mark here; wide screens already have it in the menu. */}
        <div className="flex items-center gap-2.5 lg:hidden">
          <Logo size={34} />
          <span aria-hidden className="text-xl font-semibold tracking-tight">Pockéd</span>
        </div>
        <h1 className="sr-only text-2xl font-semibold lg:not-sr-only">Home</h1>
        <div className="flex items-center gap-3">
          <SyncStatus />
          {l?.me ? <Link to="/settings" aria-label="Your profile" className="pk-press rounded-full lg:hidden"><Avatar profile={l.profiles.get(l.me)} size={36} /></Link> : null}
        </div>
      </header>
      {!supabaseConfigured ? (
        <Card>
          <p className="font-medium">Not connected</p>
          <p className="mt-1 text-sm text-muted">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to sign in and keep budgets.</p>
        </Card>
      ) : !l ? <p className="text-muted">Loading…</p> : <Budgets l={l} />}
    </div>
  )
}

export function SyncStatus() {
  const { syncing, syncError, lastSyncedAt } = useSession()
  const pending = usePendingCount()
  const online = useOnline()
  if (!supabaseConfigured) return null
  const waiting = pending ? `${pending} change${pending === 1 ? '' : 's'} waiting to sync` : ''
  if (!online) {
    return <span className="rounded-full bg-track px-3 py-1 text-xs font-medium text-muted" aria-live="polite">Offline{waiting ? ` · ${waiting}` : ''}</span>
  }
  if (syncError) {
    return (
      <button type="button" onClick={() => void syncNow()} className="rounded-full bg-danger/10 px-3 py-1 text-xs font-medium text-danger-strong" title={syncError}>
        {waiting || 'Not synced'} · Retry
      </button>
    )
  }
  return <span className="text-xs text-muted" aria-live="polite">{waiting || (syncing ? 'Syncing…' : lastSyncedAt ? 'Up to date' : '')}</span>
}

function Budgets({ l }: { l: Ledger }) {
  const [day] = useState(today)
  // 0 = the current period; -1, -2 … step back one period at a time, per budget, like the budget page.
  const [offset, setOffset] = useRemembered('offset', 0)
  const active = l.budgets.filter((b) => !b.archived_at)
  // A budget that ended by itself is archived, but still shows in the past periods it covered
  const listed = l.budgets.filter((b) => !b.archived_at || b.ends_on)
  const all = listed.map((b) => {
    const input = l.inputs.get(b.id)
    const s = input ? (offset === 0 ? summarise(input, day) : summariseOffset(input, day, offset)) : null
    // A budget that did not exist yet in that period drops out of the past view.
    return { b, s, existed: !s || (s.period.end >= b.first_period_start && !(b.archived_at && (offset === 0 || s.period.start > (b.ends_on ?? '')))) }
  })
  const shown = all.filter((r) => r.existed)
  // Goals are money put aside, not money to spend: they have their own row and stay out of the totals.
  const rows = shown.filter((r) => !isGoal(r.b))
  const goals = shown.filter((r) => isGoal(r.b))
  const canGoBack = all.some((r) => r.s && r.s.period.start > r.b.first_period_start)
  const ready = rows.map((r) => r.s).filter((s): s is PeriodSummary => s !== null)
  const total = ready.reduce((n, s) => n + s.remainder, 0)
  const topups = ready.reduce((n, s) => n + s.topups, 0)
  const spent = ready.reduce((n, s) => n + s.spent, 0)
  const starts = new Set(ready.map((s) => s.period.start))
  const ends = new Set(ready.map((s) => s.period.end))
  const first = ready.map((s) => s.period.start).sort()[0]
  const last = ready.map((s) => s.period.end).sort().at(-1)
  const archivedCount = l.budgets.length - active.length

  return (
    <>
      <ConflictBanner />
      <Notices l={l} />
      <InviteCards l={l} />
      <UnallocatedBanner l={l} />
      <Card>
        <div className="-mx-2 -mt-1 mb-2 flex items-center gap-1">
          <button type="button" aria-label="Previous period" disabled={!canGoBack} onClick={() => setOffset(offset - 1)} className="pk-press grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-track disabled:opacity-30">‹</button>
          {first && last ? (
            <button type="button" onClick={() => setOffset(0)} disabled={offset === 0} aria-label={offset === 0 ? undefined : 'Back to this period'} className="min-w-0 rounded-full disabled:cursor-default">
              <PeriodChip start={first} end={last} note={starts.size > 1 || ends.size > 1 ? 'budget periods differ' : offset === 0 ? 'now' : undefined} />
            </button>
          ) : null}
          <button type="button" aria-label="Next period" disabled={offset >= 0} onClick={() => setOffset(offset + 1)} className="pk-press grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-track disabled:opacity-30">›</button>
          <span className="flex-1" />
          <PeriodSwitch l={l} />
        </div>
        <p className="text-sm text-muted">{offset === 0 ? 'Remaining this period' : 'Remaining at the end of that period'}</p>
        <p className={`amount mt-2 text-4xl font-semibold ${total < 0 ? 'text-danger-strong' : ''}`}><AnimatedAmount value={total} /></p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-muted">Top-ups</p><p className="amount font-medium text-lime-strong">{formatIdr(topups)}</p></div>
          <div><p className="text-muted">Spent</p><p className="amount font-medium text-danger-strong">{formatIdr(spent)}</p></div>
        </div>
        {offset !== 0 ? (
          <button type="button" onClick={() => setOffset(0)} className="mt-4 text-sm font-medium underline">Back to this period</button>
        ) : (
          <div className="mt-4 -mx-2"><ActionTiles bare label="Add" tiles={[
            { to: '/tx/new?type=expense', label: 'Expense', icon: TILE_ICONS.expense, tone: 'danger' },
            { to: '/tx/new?type=topup', label: 'Top-up', icon: TILE_ICONS.topup, tone: 'lime' },
            ...(active.length > 1 ? [{ to: '/tx/new?type=move', label: 'Move', icon: TILE_ICONS.move }] : []),
          ]} /></div>
        )}
      </Card>

      {offset === 0 && active.length ? <NextBill l={l} day={day} /> : null}

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Budgets</h2>
        <PillLink to="/budgets/new">New budget</PillLink>
      </div>
      {rows.length === 0 && goals.length ? null : rows.length === 0 ? (
        <Card className="flex flex-col gap-2">
          <p className="font-medium">No budgets yet</p>
          <p className="text-sm text-muted">A budget is a pocket of money that refills every payday. Create one for groceries, bills or savings, then log what you spend from it.</p>
        </Card>
      ) : (
        <div className="pk-stagger grid gap-3 md:grid-cols-2">
          {rows.map(({ b, s }, i) => <BudgetCard key={b.id} l={l} b={b} s={s} index={i} />)}
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Goals</h2>
        {goals.length ? <PillLink to="/budgets/new?kind=goal">New goal</PillLink> : null}
      </div>
      {goals.length ? (
        <div className="pk-stagger grid gap-3 md:grid-cols-2">
          {goals.map(({ b, s }, i) => <GoalCard key={b.id} l={l} b={b} s={s} index={i} />)}
        </div>
      ) : (
        <Link to="/budgets/new?kind=goal" className="pk-press flex items-center gap-3 rounded-card border-2 border-dashed border-border p-4 hover:border-text/30">
          <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-yellow text-ink">{TILE_ICONS.save}</span>
          <span><span className="block font-medium">Saving for something?</span><span className="text-sm text-muted">Create a goal, like a trip, and watch it fill up.</span></span>
        </Link>
      )}
      {archivedCount > 0 ? <Link to="/budgets/archived" className="text-center text-sm font-medium underline">Archived budgets ({archivedCount})</Link> : null}
    </>
  )
}

/** A pill with the period setting (By month / By payday); it opens the same setting as Settings, in a sheet. */
function PeriodSwitch({ l }: { l: Ledger }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const p = l.me ? l.profiles.get(l.me) : undefined
  if (!p) return null
  const { label } = currentPeriod(l, p)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Budget period: ${label}. Change`} title={label}
        className="pk-press grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:bg-track hover:text-text">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
      {open ? <Sheet title="Budget period" onClose={close}><PaydayCard l={l} p={p} inSheet /></Sheet> : null}
    </>
  )
}

function noticeText(n: Notice): string {
  const p = n.payload ?? {}
  switch (n.kind) {
    case 'ended': return Number(p.amount) < 0 ? `${p.budget ?? 'A budget'} ended ${formatIdr(-Number(p.amount))} over.` : `${p.budget ?? 'A budget'} ended with ${formatIdr(Number(p.amount))} left.`
    case 'move_fallback': return `${p.archived_budget ?? 'A budget'} was ${p.deleted ? 'deleted' : 'archived'}, so ${p.budget ?? 'your budget'} now carries its remainder over.`
    case 'removed': return p.deleted ? `${p.budget ?? 'A shared budget'} was deleted by its owner.` : `You were removed from ${p.budget ?? 'a shared budget'}. Your past records stay with it.`
    case 'invite_at_cap': return `You were invited to ${p.budget ?? 'a budget'}, but you already have 10 active budgets. Archive one and sign in again to join.`
  }
}

/** An ended budget left money behind: send it to another budget, or dismiss to close it. */
function MoveEnded({ l, n }: { l: Ledger; n: Notice }) {
  const targets = l.budgets.filter((b) => b.owner_id === l.me && !b.archived_at)
  const [to, setTo] = useState('')
  const { run, busy, error } = useAction()
  const online = useOnline()
  if (!targets.length || !n.budget_id) return null
  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex gap-2">
        <Select aria-label="Move it to" value={to} onChange={(e) => setTo(e.target.value)} className="min-w-0 flex-1">
          <option value="">Move it to…</option>
          {targets.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <PillButton disabled={!to || busy || !online} onClick={() => void run(async () => { await moveEnded(n.budget_id!, to) })}>{busy ? 'Moving…' : 'Move'}</PillButton>
      </div>
      {!online ? <p className="text-xs text-muted">{OFFLINE_REASON}</p> : null}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}

function Notices({ l }: { l: Ledger }) {
  const { run, busy } = useAction()
  const unread = l.notices.filter((n) => !n.read_at)
  if (!unread.length) return null
  return (
    <div className="flex flex-col gap-2">
      {unread.map((n) => (
        <Card key={n.id} className="flex items-start justify-between gap-3 border-orange/60 bg-orange/10">
          <div className="min-w-0 flex-1 text-sm">
            <p>{noticeText(n)}</p>
            {n.kind === 'ended' && Number(n.payload.amount) > 0 ? <MoveEnded l={l} n={n} /> : null}
            {n.kind === 'move_fallback' && n.budget_id ? <Link to={`/budgets/${n.budget_id}/edit`} className="font-medium underline">Change rule</Link> : null}
          </div>
          <button type="button" disabled={busy} className="shrink-0 text-sm font-medium underline"
            onClick={() => void run(() => push([{ table: 'notices', row: { ...n, read_at: new Date().toISOString(), updated_at: stamp() } }]))}>
            Dismiss
          </button>
        </Card>
      ))}
    </div>
  )
}
