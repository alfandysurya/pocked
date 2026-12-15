import { describe, expect, it } from 'vitest'
import { entryAction } from './periodEnds'

const rules = [{ effectiveFrom: '2000-01-01', paydayDay: 25, toFriday: true }]
const entry = (over: Partial<Parameters<typeof entryAction>[1]> = {}) => ({
  id: 'c1', budget_id: 'b', period_start: '2026-10-23', kind: 'carry' as const, amount: 100_000, lands_on: '2026-11-25', deleted_at: null, ...over,
})

describe('entryAction', () => {
  const today = '2026-12-14' // inside 25 Nov – 24 Dec
  it('offers "Move instead" on a positive carry into the open period', () => {
    expect(entryAction([entry()], entry(), rules, today)).toBe('move_instead')
  })
  it('offers "Undo move" on a move', () => {
    const e = entry({ kind: 'move' })
    expect(entryAction([e], e, rules, today)).toBe('undo_move')
  })
  it('offers nothing on a negative or zero carry, or a close entry', () => {
    expect(entryAction([], entry({ amount: -5 }), rules, today)).toBeNull()
    expect(entryAction([], entry({ amount: 0 }), rules, today)).toBeNull()
    expect(entryAction([], entry({ kind: 'close', lands_on: null }), rules, today)).toBeNull()
  })
  it('offers nothing once the landing period has ended', () => {
    expect(entryAction([entry()], entry(), rules, '2026-12-25')).toBeNull()
  })
  it('offers nothing on an older entry', () => {
    const old = entry({ id: 'c0', period_start: '2026-09-25', lands_on: '2026-10-23' })
    expect(entryAction([old, entry()], old, rules, '2026-10-30')).toBeNull()
  })
})
