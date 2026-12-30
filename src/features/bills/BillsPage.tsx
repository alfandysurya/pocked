// /bills: what is charged on which day of a month, and what comes next.
import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { AnimatedAmount } from '../../ui/AnimatedAmount'
import { PillButton } from '../../ui/PillButton'
import { AmountInput, ErrorText, Field, PageHeader, PillLink, useAction } from '../../ui/forms'
import { Sheet } from '../../ui/Sheet'
import { toast } from '../../ui/Toast'
import { formatIdr, parseIdr } from '../../domain/money'
import type { Ymd } from '../../domain/period'
import { addMonths, everyLabel, monthEnd, monthGrid } from '../../domain/schedule'
import { useRemembered } from '../../app/navMemory'
import { today } from '../../data/session'
import { can, useLedger, type Ledger } from '../../data/hooks'
import type { Subscription } from '../../data/types'
import { enterCharge } from './actions'
import { chargesIn, nextCharges, stoppedReason, toEnter, whenLabel, type Charge } from './model'
import { SubIcon } from './SubIcon'

const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' })
const nameOfMonth = (m: string) => monthName.format(new Date(`${m}-01T00:00:00Z`))
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ADD = '/tx/new?type=expense&repeat=month'

export default function BillsPage() {
  const l = useLedger()
  const [day] = useState(today)
  const [month, setMonth] = useRemembered('month', day.slice(0, 7))
  const [picked, setPicked] = useRemembered<Ymd | null>('day', null)
  const [entering, setEntering] = useState<Charge | null>(null)
  const closeEntering = useCallback(() => setEntering(null), [])
  if (!l) return <p className="text-muted">Loading…</p>

  const subs = l.subscriptions.filter((s) => !s.deleted_at)
  const charges = chargesIn(l, `${month}-01`, monthEnd(month), day)
  const total = charges.reduce((n, c) => n + c.amount, 0)
  const waiting = toEnter(l, day)
  const next = nextCharges(l, day)
  const stopped = subs.flatMap((s) => { const why = stoppedReason(l, s, day); return why ? [{ s, why }] : [] })
  const go = (m: string) => { setMonth(m); setPicked(null) }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Bills" action={<PillLink to={ADD}>Add</PillLink>} />
      <div className="text-center">
        <p className="amount text-4xl font-semibold"><AnimatedAmount value={total} /></p>
        <p className="mt-1 text-sm text-muted">Charges in {nameOfMonth(month)}</p>
      </div>
      <Calendar month={month} day={day} charges={charges} picked={picked} onPick={(d) => setPicked(d === picked ? null : d)} onMonth={go} />
      {picked ? (
        <Section title={whenLabel(picked, day)} action={<button type="button" onClick={() => setPicked(null)} className="text-sm font-medium underline">Show all</button>}>
          {charges.filter((c) => c.date === picked).map((c) => <ChargeRow key={c.key} l={l} c={c} day={day} onEnter={setEntering} />)}
        </Section>
      ) : (
        <>
          {waiting.length ? <Section title="Enter the amount">{waiting.map((c) => <ChargeRow key={c.key} l={l} c={c} day={day} onEnter={setEntering} />)}</Section> : null}
          {next.length ? <Section title="Upcoming">{next.map((c) => <ChargeRow key={c.key} l={l} c={c} day={day} onEnter={setEntering} />)}</Section> : null}
          {stopped.length ? <Section title="Not charging">{stopped.map(({ s, why }) => <StoppedRow key={s.id} s={s} why={why} />)}</Section> : null}
          {!subs.length ? (
            <Card className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted">Add what you pay for regularly, such as Netflix or rent. Each charge is recorded as an expense on its date.</p>
              <PillLink to={ADD} variant="primary">Add subscription</PillLink>
            </Card>
          ) : null}
        </>
      )}
      {entering ? <EnterSheet c={entering} day={day} onClose={closeEntering} /> : null}
    </div>
  )
}

/** The month as a ring-bound calendar page: an icon on each day with a charge, and how many when there are several. */
function Calendar({ month, day, charges, picked, onPick, onMonth }: { month: string; day: Ymd; charges: Charge[]; picked: Ymd | null; onPick: (d: Ymd) => void; onMonth: (m: string) => void }) {
  const byDay = new Map<Ymd, Charge[]>()
  for (const c of charges) byDay.set(c.date, [...(byDay.get(c.date) ?? []), c])
  const now = day.slice(0, 7)
  const arrow = 'pk-press grid h-10 w-10 place-items-center rounded-full text-lg hover:bg-track'
  return (
    <div className="relative pt-2">
      <div aria-hidden className="absolute inset-x-7 top-0 z-10 flex justify-between">
        {Array.from({ length: 12 }, (_, i) => <span key={i} className="h-4 w-1.5 rounded-full border border-border bg-gradient-to-b from-muted/50 to-surface" />)}
      </div>
      <Card className="px-3 pt-5 pb-4">
        <div className="flex items-center justify-between pl-2">
          <h2 className="font-semibold">{nameOfMonth(month)} <span className="font-normal text-muted">{month.slice(0, 4)}</span></h2>
          <div className="flex items-center">
            {month !== now ? <button type="button" onClick={() => onMonth(now)} className="mr-1 min-h-9 rounded-full bg-track px-3 text-xs font-semibold">Today</button> : null}
            <button type="button" aria-label="Previous month" onClick={() => onMonth(addMonths(month, -1))} className={arrow}>‹</button>
            <button type="button" aria-label="Next month" onClick={() => onMonth(addMonths(month, 1))} className={arrow}>›</button>
          </div>
        </div>
        <div aria-hidden className="mt-2 grid grid-cols-7 text-center text-[11px] text-muted">{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-y-1">
          {monthGrid(month).flat().map((d) => {
            const n = Number(d.slice(8))
            const list = byDay.get(d)
            if (d.slice(0, 7) !== month) return <span key={d} aria-hidden className="grid h-12 place-items-center text-sm text-muted/50">{n}</span>
            if (!list) {
              return (
                <span key={d} className="grid h-12 place-items-center text-sm">
                  <span aria-current={d === day ? 'date' : undefined} className={`grid h-9 w-9 place-items-center rounded-full ${d === day ? 'bg-text font-semibold text-on-text' : ''}`}>{n}</span>
                </span>
              )
            }
            const first = list.find((c) => c.enter) ?? list[0]
            return (
              <button key={d} type="button" aria-pressed={picked === d} aria-current={d === day ? 'date' : undefined}
                aria-label={`${whenLabel(d, day)}: ${list.map((c) => c.sub.name).join(', ')}`} onClick={() => onPick(d)}
                className="pk-press relative grid h-12 place-items-center">
                <span className={`relative rounded-[12px] ${picked === d ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : first.enter ? 'ring-2 ring-orange' : ''}`}>
                  <SubIcon icon={first.sub.icon} name={first.sub.name} size={38} />
                  {list.length > 1 ? <span className="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-lime px-1 text-[11px] leading-none font-bold text-ink">{list.length}</span> : null}
                  <span className={`absolute -right-1.5 -bottom-1 rounded-full px-1 text-[10px] leading-[14px] font-semibold ${d === day ? 'bg-text text-on-text' : 'bg-surface text-text'}`}>{n}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2>{action}</div>
      <Card className="divide-y divide-border py-1">{children}</Card>
    </section>
  )
}

function ChargeRow({ l, c, day, onEnter }: { l: Ledger; c: Charge; day: Ymd; onEnter: (c: Charge) => void }) {
  const text = (
    <>
      <SubIcon icon={c.sub.icon} name={c.sub.name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{c.sub.name}</span>
        <span className="block truncate text-xs text-muted">{whenLabel(c.date, day)} · {l.byId.get(c.sub.budget_id)?.name}</span>
      </span>
    </>
  )
  if (c.enter && can(l, c.sub.budget_id, 'add_expense')) {
    return (
      <div className="flex items-center gap-3 py-3">
        <Link to={`/bills/${c.sub.id}`} className="flex min-w-0 flex-1 items-center gap-3">{text}</Link>
        <button type="button" aria-label={`Enter the amount for ${c.sub.name}`} onClick={() => onEnter(c)} className="pk-press min-h-10 shrink-0 rounded-full bg-text px-4 text-sm font-semibold text-on-text">Enter</button>
      </div>
    )
  }
  return (
    <Link to={c.tx ? `/tx/${c.tx.id}` : `/bills/${c.sub.id}`} className="flex items-center gap-3 py-3">
      {text}
      <span className="shrink-0 text-right">
        <span className="amount block font-semibold">{!c.tx && c.sub.varies ? '± ' : ''}{formatIdr(c.amount)}</span>
        <span className="block text-xs text-muted">{c.tx ? 'Recorded' : everyLabel(c.sub)}</span>
      </span>
    </Link>
  )
}

function StoppedRow({ s, why }: { s: Subscription; why: string }) {
  return (
    <Link to={`/bills/${s.id}`} className="flex items-center gap-3 py-3">
      <span className="opacity-50"><SubIcon icon={s.icon} name={s.name} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{s.name}</span>
        <span className="block truncate text-xs text-muted">{why}</span>
      </span>
      <span className="amount shrink-0 font-semibold text-muted">{formatIdr(s.amount)}</span>
    </Link>
  )
}

/** Asks for the amount of a charge whose price varies. */
function EnterSheet({ c, day, onClose }: { c: Charge; day: Ymd; onClose: () => void }) {
  const [amount, setAmount] = useState('')
  const { busy, error, setError, run } = useAction()
  const save = (e: FormEvent) => {
    e.preventDefault()
    const n = parseIdr(amount)
    if (!n) return setError('Enter an amount above zero.')
    void run(async () => { await enterCharge(c.sub, c.date, n); onClose(); toast(`${c.sub.name}: ${formatIdr(n)} recorded`) })
  }
  return (
    <Sheet title={c.sub.name} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <Card><Field label={`Amount for ${c.date === day ? 'today' : whenLabel(c.date, day)}`}>{(id) => <AmountInput id={id} value={amount} onChange={setAmount} autoFocus />}</Field></Card>
        <ErrorText>{error}</ErrorText>
        <PillButton type="submit" block disabled={busy}>{busy ? 'Saving…' : 'Add expense'}</PillButton>
        <PillButton type="button" variant="ghost" block disabled={busy} onClick={() => void run(async () => { await enterCharge(c.sub, c.date, c.sub.amount, true); onClose() })}>Not charged this time</PillButton>
      </form>
    </Sheet>
  )
}
