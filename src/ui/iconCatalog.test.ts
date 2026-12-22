import { describe, expect, it } from 'vitest'
import { ALL_ICONS, searchIcons, suggestIcons } from './iconCatalog'

describe('icon catalogue', () => {
  it('has a large set with names', () => {
    expect(ALL_ICONS.length).toBeGreaterThan(150)
    expect(ALL_ICONS.every((e) => e.icon && e.name)).toBe(true)
  })
  it('finds icons in English and Indonesian', () => {
    expect(searchIcons('fuel')[0].icon).toBe('⛽')
    expect(searchIcons('bensin').map((e) => e.icon)).toContain('⛽')
    expect(searchIcons('listrik')[0].icon).toBe('💡')
    expect(searchIcons('kopi')[0].icon).toBe('☕')
    expect(searchIcons('zzzz')).toEqual([])
  })
  it('suggests icons from a name', () => {
    expect(suggestIcons('Groceries')[0].icon).toBe('🛒')
    expect(suggestIcons('Uang Sekolah').map((e) => e.icon)).toContain('🎒')
  })
  it('prefers an exact name over a longer name that starts the same', () => {
    const first = (n: string) => suggestIcons(n)[0].icon
    expect(['Home', 'Tax', 'Gifts', 'Fun'].map(first)).toEqual(['🏠', '🧮', '🎁', '🎉'])
  })
})
