import { expect, it } from 'vitest'
import { formatRange } from './dates'

it('formats a period range', () => {
  expect(formatRange('2026-11-25', '2026-12-24')).toBe('25 Nov – 24 Dec')
})
