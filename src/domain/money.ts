// Money is a JS number of whole rupiah (IDR only, FR: whole rupiah). Exact up to ~9e15.
const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0, minimumFractionDigits: 0 })

/** "Rp 1.250.000" (the space is a no-break space, as Intl prints it). */
export function formatIdr(amount: number): string {
  return idr.format(amount)
}

export const MAX_AMOUNT = 999_999_999_999_999

/** Parses what people type: "1.250.000", "1250000", "Rp 1.250.000", "1,25jt", "500rb", "2m" (miliar).
 *  Returns null when it is not a whole, positive-or-zero amount within the database limit. */
export function parseIdr(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/^rp\.?\s*/, '').replace(/\s+/g, '')
  if (!s) return null
  const m = s.match(/^(\d+(?:[.,]\d+)*)(jt|juta|rb|ribu|k|m|miliar)?$/)
  if (!m) return null
  const [, num, unit] = m
  let value: number
  if (unit) {
    // With a unit, "," or "." is a decimal separator: 1,25jt = 1.250.000
    value = Number(num.replace(',', '.'))
    const mult = unit === 'jt' || unit === 'juta' ? 1e6 : unit === 'm' || unit === 'miliar' ? 1e9 : 1e3
    value = Math.round(value * mult)
  } else {
    // Without a unit, "." and "," group thousands: 1.250.000
    if (!/^\d{1,3}([.,]\d{3})*$/.test(num) && !/^\d+$/.test(num)) return null
    value = Number(num.replace(/[.,]/g, ''))
  }
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_AMOUNT) return null
  return value
}
