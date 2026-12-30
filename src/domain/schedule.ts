// Dates a subscription is charged on. Pure; the server mirrors chargeDate() and chargeId() in
// supabase/migrations/0011_subscriptions.sql and records the charges.
import { addDays, type Ymd } from './period'

export type Unit = 'week' | 'month' | 'year'
export type Schedule = {
  unit: Unit; every: number
  /** The first charge; the others are counted from it. */
  starts_on: Ymd
  ends_on?: Ymd | null
  /** No charge before this date (moves forward when a pause ends). */
  charges_from: Ymd
  /** No charge on or after this date while set. */
  paused_from?: Ymd | null
}

/** Date of charge n (0 = the first). The 31st becomes the last day of a short month, then the 31st again. */
export function chargeDate(s: Pick<Schedule, 'starts_on' | 'unit' | 'every'>, n: number): Ymd {
  if (s.unit === 'week') return addDays(s.starts_on, 7 * s.every * n)
  const [y, m, d] = s.starts_on.split('-').map(Number)
  const months = m - 1 + s.every * n * (s.unit === 'year' ? 12 : 1)
  const last = new Date(Date.UTC(y, months + 1, 0))
  last.setUTCDate(Math.min(d, last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}

const LIMIT = 5000

/** Charge dates from `from` to `to`, both included. */
export function chargesBetween(s: Schedule, from: Ymd, to: Ymd): Ymd[] {
  const out: Ymd[] = []
  for (let n = 0; n < LIMIT; n++) {
    const d = chargeDate(s, n)
    if (d > to || (s.ends_on && d > s.ends_on) || (s.paused_from && d >= s.paused_from)) break
    if (d >= from && d >= s.charges_from) out.push(d)
  }
  return out
}

/** The first charge on or after `from` that `taken` does not hold, or null when there is none left. */
export function nextCharge(s: Schedule, from: Ymd, taken: (d: Ymd) => boolean = () => false): Ymd | null {
  for (let n = 0; n < LIMIT; n++) {
    const d = chargeDate(s, n)
    if ((s.ends_on && d > s.ends_on) || (s.paused_from && d >= s.paused_from)) return null
    if (d >= from && d >= s.charges_from && !taken(d)) return d
  }
  return null
}

const UNITS: Record<Unit, string> = { week: 'week', month: 'month', year: 'year' }
/** "Every month", "Every 3 months" */
export const everyLabel = (s: Pick<Schedule, 'unit' | 'every'>) =>
  s.every === 1 ? `Every ${UNITS[s.unit]}` : `Every ${s.every} ${UNITS[s.unit]}s`

const NAMESPACE = '6553930e8f564a10bc2b1152a3c47066'

/** Same id on every device for one charge of a subscription (uuidv5), so it can't be recorded twice. */
export async function chargeId(subscriptionId: string, date: Ymd): Promise<string> {
  const ns = Uint8Array.from(NAMESPACE.match(/../g)!, (h) => parseInt(h, 16))
  const name = new TextEncoder().encode(`${subscriptionId}:${date}`)
  const bytes = new Uint8Array([...ns, ...name])
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes)).slice(0, 16)
  h[6] = (h[6] & 0x0f) | 0x50
  h[8] = (h[8] & 0x3f) | 0x80
  const x = [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
}

/** The weeks a month's calendar shows, Sunday first, with the days around it. `month` is 'YYYY-MM'. */
export function monthGrid(month: string): Ymd[][] {
  const first = `${month}-01`
  const start = addDays(first, -new Date(first + 'T00:00:00Z').getUTCDay())
  const end = monthEnd(month)
  const weeks: Ymd[][] = []
  for (let d = start; d <= end; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)))
  return weeks
}

export const monthEnd = (month: string): Ymd => addDays(`${addMonths(month, 1)}-01`, -1)

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
