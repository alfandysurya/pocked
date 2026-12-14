import { describe, expect, it } from 'vitest'
import { activeNamed, archivedNamed, moveInList } from './order'

const list = [{ id: 'a', sort: 0 }, { id: 'b', sort: 1 }, { id: 'c', sort: 2 }]

describe('moveInList', () => {
  it('swaps with the neighbour and returns only rows whose sort changed', () => {
    expect(moveInList(list, 'c', -1)).toEqual([{ id: 'c', sort: 1 }, { id: 'b', sort: 2 }])
    expect(moveInList(list, 'a', 1)).toEqual([{ id: 'b', sort: 0 }, { id: 'a', sort: 1 }])
  })
  it('does nothing at either end', () => {
    expect(moveInList(list, 'a', -1)).toEqual([])
    expect(moveInList(list, 'c', 1)).toEqual([])
  })
  it('renumbers lists with equal sort values', () => {
    const flat = [{ id: 'a', sort: 3 }, { id: 'b', sort: 3 }, { id: 'c', sort: 3 }]
    expect(moveInList(flat, 'b', -1)).toEqual([{ id: 'b', sort: 0 }, { id: 'a', sort: 1 }, { id: 'c', sort: 2 }])
  })
})

describe('names', () => {
  const cats = [{ name: 'Food', archived_at: null }, { name: 'Gym ', archived_at: '2026-01-01' }]
  it('finds an archived name to restore instead', () => {
    expect(archivedNamed(cats, ' gym')?.name).toBe('Gym ')
    expect(archivedNamed(cats, 'food')).toBeUndefined()
    expect(activeNamed(cats, 'FOOD')?.name).toBe('Food')
  })
})
