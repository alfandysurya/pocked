import { describe, expect, it } from 'vitest'
import { formatIdr, parseIdr } from './money'

const nbsp = (s: string) => s.replace(/ /g, ' ')

describe('formatIdr', () => {
  it('prints whole rupiah with dots', () => {
    expect(nbsp(formatIdr(1250000))).toBe('Rp 1.250.000')
    expect(nbsp(formatIdr(0))).toBe('Rp 0')
  })
})

describe('parseIdr', () => {
  it.each([
    ['1.250.000', 1250000],
    ['1250000', 1250000],
    ['Rp 1.250.000', 1250000],
    ['1,25jt', 1250000],
    ['1.5jt', 1500000],
    ['500rb', 500000],
    ['45k', 45000],
    ['2m', 2000000000],
    ['0', 0],
  ])('%s -> %d', (input, expected) => {
    expect(parseIdr(input)).toBe(expected)
  })

  it.each(['', 'abc', '1.25', '-5', '12.34.5', '9999999999999999'])('rejects %j', (input) => {
    expect(parseIdr(input)).toBeNull()
  })
})
