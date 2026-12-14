import type { Ymd } from './period'

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** "25 Nov – 24 Dec" */
export function formatRange(start: Ymd, end: Ymd): string {
  return `${day.format(new Date(start + 'T00:00:00Z'))} – ${day.format(new Date(end + 'T00:00:00Z'))}`
}
