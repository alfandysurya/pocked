import { useState, type FormEvent } from 'react'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, Segmented, Select, TextInput, Toggle, useAction } from '../../ui/forms'
import type { Ledger } from '../../data/hooks'
import { rulesOf } from '../../data/sync'
import { today } from '../../data/session'
import type { Budget, Profile } from '../../data/types'
import { applyPaydayChange, baseRule, onceRange, type PaydayChange } from '../../domain/payday'
import { periodFor, type PaydayRule, type Period } from '../../domain/period'
import { formatRange, ordinal } from '../../domain/dates'
import { DEFAULT_PAYDAY } from '../../domain/plan'
import { changePaydays } from '../budgets/actions'

const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const fmt = (d: string) => longDay.format(new Date(d + 'T00:00:00Z'))

type Mode = 'month' | 'payday'
/** "By month" is stored as a payday on the 1st with no Friday shift: periods run 1st to last day. */
const isMonth = (r: Pick<PaydayRule, 'paydayDay' | 'toFriday'> | undefined) => r?.paydayDay === 1 && !r.toFriday

/** Settings > Budget period: by calendar month or payday to payday, for every budget you own. A payday that
 *  moves for one month (salary early before a holiday) is a separate, smaller form below. */
/** The user's period setting: the rule of a budget they own on their usual payday, else the profile day. */
export function currentPeriod(l: Ledger, p: Profile) {
  const owned = l.budgets.filter((b) => b.owner_id === p.user_id && !b.archived_at)
  const rulesById = new Map(owned.map((b) => [b.id, rulesOf(l.paydays.filter((x) => x.budget_id === b.id))]))
  const usualDay = p.default_payday_day ?? DEFAULT_PAYDAY
  const ownBudget = owned.find((b) => baseRule(rulesById.get(b.id) ?? [])?.paydayDay === usualDay)
  const current: PaydayRule = (ownBudget && baseRule(rulesById.get(ownBudget.id)!)) || { effectiveFrom: '2000-01-01', paydayDay: usualDay, toFriday: usualDay !== 1 }
  const now = periodFor(today(), ownBudget ? rulesById.get(ownBudget.id)! : [current])
  const mode: Mode = isMonth(current) ? 'month' : 'payday'
  const label = mode === 'month' ? 'By month' : `By payday · ${ordinal(current.paydayDay)}`
  return { owned, rulesById, current, now, mode, label }
}

export function PaydayCard({ l, p, inSheet = false }: { l: Ledger; p: Profile; inSheet?: boolean }) {
  const { owned, rulesById, current, now } = currentPeriod(l, p)
  const [saved, setSaved] = useState<string | null>(null)
  const currentMode: Mode = isMonth(current) ? 'month' : 'payday'
  const sharedIn = l.budgets.some((b) => b.owner_id !== p.user_id && !b.archived_at)
  return (
    <>
      <PeriodForm key={`${current.paydayDay}|${current.toFriday}`} l={l} p={p} owned={owned} rulesById={rulesById} current={current} currentMode={currentMode} sharedIn={sharedIn} now={now} saved={saved} setSaved={setSaved} inSheet={inSheet} />
      {currentMode === 'payday' && owned.length ? (
        inSheet ? (
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              Paid on a different day this month? <span aria-hidden className="transition-transform group-open:rotate-180">▾</span>
            </summary>
            <div className="mt-2"><OnceForm l={l} owned={owned} rulesById={rulesById} current={current} /></div>
          </details>
        ) : <OnceForm l={l} owned={owned} rulesById={rulesById} current={current} />
      ) : null}
    </>
  )
}

type FormProps = { l: Ledger; owned: Budget[]; rulesById: Map<string, PaydayRule[]>; current: PaydayRule }

function PeriodForm({ l, p, owned, rulesById, current, currentMode, sharedIn, now, saved, setSaved, inSheet }: FormProps & {
  p: Profile; currentMode: Mode; sharedIn: boolean; now: Period; saved: string | null; setSaved: (s: string | null) => void; inSheet: boolean
}) {
  const [mode, setMode] = useState<Mode>(currentMode)
  const [day, setDay] = useState(currentMode === 'month' ? DEFAULT_PAYDAY : current.paydayDay)
  const [toFriday, setToFriday] = useState(currentMode === 'month' ? true : current.toFriday)
  const change: PaydayChange = mode === 'month' ? { kind: 'onward', paydayDay: 1, toFriday: false } : { kind: 'onward', paydayDay: day, toFriday }
  const unchanged = change.paydayDay === current.paydayDay && change.toFriday === current.toFriday
  const { busy, error, run } = useAction()
  const pick = usePicked(owned)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSaved(null)
    void run(async () => {
      await changePaydays(l, pick.ids(), change, p)
      setSaved(mode === 'month' ? 'Periods now follow the calendar month.' : `Payday is now the ${ordinal(day)}.`)
    })
  }
  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div>
          {inSheet ? null : <h2 className="font-semibold">Budget period</h2>}
          <p className="text-sm text-muted">
            {currentMode === 'month' ? 'By month: the 1st to the last day.' : `By payday: the ${ordinal(current.paydayDay)} to the day before the next payday${current.toFriday ? ', a weekend payday moves to Friday' : ''}.`}
            {' '}This period: <span className="font-medium text-text">{formatRange(now.start, now.end)}</span>.
          </p>
        </div>
        <Segmented label="Budget period" value={mode} onChange={(m) => { setMode(m); setSaved(null) }}
          options={[{ value: 'month', label: 'By month' }, { value: 'payday', label: 'By payday' }]} />
        {mode === 'month' ? (
          <p className="rounded-input bg-track p-3 text-sm">Each period runs from the 1st to the last day of the month, whatever day your salary comes in.</p>
        ) : (
          <>
            <Field label="Payday (day of the month)" hint="Each period runs from one payday to the day before the next.">
              {(id) => (
                <Select id={id} value={day} onChange={(e) => { setDay(Number(e.target.value)); setSaved(null) }}>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              )}
            </Field>
            <Toggle label="Weekend payday moves to Friday" checked={toFriday} onChange={(v) => { setToFriday(v); setSaved(null) }} />
          </>
        )}
        <BudgetPicks owned={owned} rulesById={rulesById} change={change} pick={pick} />
        <p className="text-xs text-muted">
          Starts after today. Past periods keep their dates.{sharedIn ? ' Budgets shared with you follow their owner’s period.' : ''}
        </p>
        <ErrorText>{error}</ErrorText>
        {saved ? <p role="status" className="text-sm text-lime-strong">{saved}</p> : null}
        <PillButton type="submit" disabled={busy || unchanged}>{busy ? 'Saving…' : 'Save period'}</PillButton>
      </form>
    </Card>
  )
}

function OnceForm({ l, owned, rulesById, current }: FormProps) {
  const range = onceRange([current], today())
  const [date, setDate] = useState(range.usual)
  const [saved, setSaved] = useState<string | null>(null)
  const { busy, error, setError, run } = useAction()
  const pick = usePicked(owned)
  const change: PaydayChange = { kind: 'once', date }
  const ok = date >= range.min && date <= range.max
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSaved(null)
    if (!ok) return setError(`Pick a date between ${fmt(range.min)} and ${fmt(range.max)}.`)
    void run(async () => { await changePaydays(l, pick.ids(), change); setSaved(`Next payday moved to ${fmt(date)}.`) })
  }
  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <h2 className="font-semibold">Paid on a different day this month?</h2>
          <p className="text-sm text-muted">Move just the next payday, for example when salary comes early before a holiday. The month after goes back to the {ordinal(current.paydayDay)}.</p>
        </div>
        <Field label="Next payday" hint={`Usually ${fmt(range.usual)}.`}>
          {(id) => <TextInput id={id} type="date" required value={date} min={range.min} max={range.max} onChange={(e) => { setDate(e.target.value); setSaved(null); setError(null) }} />}
        </Field>
        <BudgetPicks owned={owned} rulesById={rulesById} change={change} pick={pick} />
        <ErrorText>{error}</ErrorText>
        {saved ? <p role="status" className="text-sm text-lime-strong">{saved}</p> : null}
        <PillButton type="submit" variant="secondary" disabled={busy || !ok || date === range.usual}>{busy ? 'Saving…' : 'Move next payday'}</PillButton>
      </form>
    </Card>
  )
}

function usePicked(owned: Budget[]) {
  const [off, setOff] = useState<Set<string>>(() => new Set())
  return {
    has: (id: string) => !off.has(id),
    toggle: (id: string, on: boolean) => setOff((s) => { const n = new Set(s); if (on) n.delete(id); else n.add(id); return n }),
    ids: () => owned.filter((b) => !off.has(b.id)).map((b) => b.id),
  }
}

/** The budgets the change moves (all ticked, folded away), with the new end of the current period up front. */
function BudgetPicks({ owned, rulesById, change, pick }: { owned: Budget[]; rulesById: Map<string, PaydayRule[]>; change: PaydayChange; pick: ReturnType<typeof usePicked> }) {
  if (!owned.length) return <p className="text-sm text-muted">New budgets will start with this period.</p>
  const ends = (id: string) => {
    const rules = rulesById.get(id) ?? []
    try { return { before: periodFor(today(), rules).end, after: periodFor(today(), applyPaydayChange(rules, change, today())).end } } catch { return null }
  }
  const picked = owned.filter((b) => pick.has(b.id))
  const first = picked[0] ? ends(picked[0].id) : null
  return (
    <div className="flex flex-col gap-2">
      {first && first.after !== first.before ? (
        <p className="rounded-input bg-lime/20 p-3 text-sm">This period will end <b className="font-semibold">{fmt(first.after)}</b> instead of {fmt(first.before)}.</p>
      ) : null}
      <details className="group rounded-input border border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm [&::-webkit-details-marker]:hidden">
          <span>Applies to {picked.length === owned.length ? `all ${owned.length}` : `${picked.length} of ${owned.length}`} budget{owned.length === 1 ? '' : 's'} you own</span>
          <span className="font-semibold underline group-open:hidden">Change</span>
          <span className="hidden font-semibold group-open:inline">Done</span>
        </summary>
        <fieldset className="flex flex-col gap-1 border-t border-border px-3 py-2">
          <legend className="sr-only">Budgets to change</legend>
          {owned.map((b) => {
            const v = ends(b.id)
            const on = pick.has(b.id)
            return (
              <label key={b.id} className="flex min-h-11 items-center gap-3">
                <input type="checkbox" className="h-5 w-5 accent-[var(--lime-strong)]" checked={on} onChange={(e) => pick.toggle(b.id, e.target.checked)} />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                {v ? (
                  <span className="shrink-0 text-xs text-muted">
                    ends {fmt(v.before)}{v.after !== v.before && on ? <> → <b className="font-semibold text-text">{fmt(v.after)}</b></> : null}
                  </span>
                ) : null}
              </label>
            )
          })}
        </fieldset>
      </details>
    </div>
  )
}
