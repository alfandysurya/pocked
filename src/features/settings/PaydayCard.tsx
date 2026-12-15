import { useState, type FormEvent } from 'react'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, Segmented, Select, TextInput, Toggle, useAction } from '../../ui/forms'
import type { Ledger } from '../../data/hooks'
import { rulesOf } from '../../data/sync'
import { today } from '../../data/session'
import type { Profile } from '../../data/types'
import { applyPaydayChange, onceRange, type PaydayChange } from '../../domain/payday'
import { periodFor, type PaydayRule } from '../../domain/period'
import { DEFAULT_PAYDAY } from '../../domain/plan'
import { changePaydays } from '../budgets/actions'

const longDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const fmt = (d: string) => longDay.format(new Date(d + 'T00:00:00Z'))
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

/** Settings > Payday: move the payday of every budget you own, from now on or for one month only. */
export function PaydayCard({ l, p }: { l: Ledger; p: Profile }) {
  const usualDay = p.default_payday_day ?? DEFAULT_PAYDAY
  const owned = l.budgets.filter((b) => b.owner_id === p.user_id && !b.archived_at)
  const sharedIn = l.budgets.some((b) => b.owner_id !== p.user_id && !b.archived_at)
  const rulesById = new Map(owned.map((b) => [b.id, rulesOf(l.paydays.filter((x) => x.budget_id === b.id))]))
  const [kind, setKind] = useState<PaydayChange['kind']>('onward')
  const [day, setDay] = useState(usualDay)
  const [toFriday, setToFriday] = useState(true)
  const usualRules: PaydayRule[] = [{ effectiveFrom: '2000-01-01', paydayDay: usualDay, toFriday: true }]
  const range = onceRange(usualRules, today())
  const [date, setDate] = useState(range.usual)
  const [picked, setPicked] = useState<Set<string>>(() => new Set(owned.map((b) => b.id)))
  const [saved, setSaved] = useState<string | null>(null)
  const { busy, error, setError, run } = useAction()

  const change: PaydayChange = kind === 'onward' ? { kind, paydayDay: day, toFriday } : { kind, date }
  const preview = (id: string) => {
    const rules = rulesById.get(id)
    if (!rules?.length) return null
    const before = periodFor(today(), rules)
    try {
      const after = periodFor(today(), applyPaydayChange(rules, change, today()))
      return { before: before.end, after: after.end }
    } catch { return null }
  }
  const dateOk = kind === 'onward' || (date >= range.min && date <= range.max)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSaved(null)
    if (!dateOk) return setError(`Pick a date between ${fmt(range.min)} and ${fmt(range.max)}.`)
    void run(async () => {
      await changePaydays(l, owned.filter((b) => picked.has(b.id)).map((b) => b.id), change, p)
      setSaved(kind === 'onward' ? `Payday is now the ${ordinal(day)}.` : `Next payday moved to ${fmt(date)}.`)
    })
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <h2 className="font-semibold">Payday</h2>
          <p className="text-sm text-muted">Usually the {ordinal(usualDay)}. Each period runs from one payday to the day before the next.</p>
        </div>
        <Segmented label="Change payday" value={kind} onChange={(k) => { setKind(k); setSaved(null); setError(null) }}
          options={[{ value: 'onward', label: 'From now on' }, { value: 'once', label: 'Just this month' }]} />
        {kind === 'onward' ? (
          <>
            <Field label="Day of the month" hint="Starts from the next payday. Past periods keep their dates.">
              {(id) => (
                <Select id={id} value={day} onChange={(e) => { setDay(Number(e.target.value)); setSaved(null) }}>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              )}
            </Field>
            <Toggle label="Weekend payday moves to Friday" checked={toFriday} onChange={setToFriday} />
          </>
        ) : (
          <Field label="Next payday" hint={`Instead of ${fmt(range.usual)}. The month after goes back to the ${ordinal(usualDay)}.`}>
            {(id) => <TextInput id={id} type="date" required value={date} min={range.min} max={range.max} onChange={(e) => { setDate(e.target.value); setSaved(null) }} />}
          </Field>
        )}
        {owned.length ? (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-medium">Budgets to move</legend>
            {owned.map((b) => {
              const v = preview(b.id)
              return (
                <label key={b.id} className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--lime-strong)]" checked={picked.has(b.id)}
                    onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(b.id); else n.delete(b.id); return n })} />
                  <span className="min-w-0 flex-1 truncate">{b.name}</span>
                  {v ? (
                    <span className="shrink-0 text-xs text-muted">
                      ends {fmt(v.before)}{v.after !== v.before && picked.has(b.id) ? <> → <b className="font-semibold text-text">{fmt(v.after)}</b></> : null}
                    </span>
                  ) : null}
                </label>
              )
            })}
          </fieldset>
        ) : <p className="text-sm text-muted">New budgets will start with this payday.</p>}
        {sharedIn ? <p className="text-xs text-muted">Budgets shared with you follow their owner's payday.</p> : null}
        <ErrorText>{error}</ErrorText>
        {saved ? <p role="status" className="text-sm text-lime-strong">{saved}</p> : null}
        <PillButton type="submit" disabled={busy || !dateOk || (kind === 'onward' && day === usualDay && !owned.some((b) => picked.has(b.id) && preview(b.id)?.after !== preview(b.id)?.before))}>
          {busy ? 'Saving…' : 'Save payday'}
        </PillButton>
      </form>
    </Card>
  )
}

