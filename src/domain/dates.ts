import type { Ymd } from './period'

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** "25 Nov – 24 Dec" */
export function formatRange(start: Ymd, end: Ymd): string {
  return `${day.format(new Date(start + 'T00:00:00Z'))} – ${day.format(new Date(end + 'T00:00:00Z'))}`
}

/** 1 → "1st", 22 → "22nd", 28 → "28th". */
export const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

const dayYear = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** "30 Jun 2027" */
export const formatDate = (d: Ymd) => dayYear.format(new Date(d + 'T00:00:00Z'))
