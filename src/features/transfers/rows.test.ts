import { describe, expect, it } from 'vitest'
import { buildTransferPair, deletedPair, pairOf, transferProblem } from './rows'

const ids = { out: 'o1', in: 'i1', transfer: 't1' }
const draft = { fromId: 'groceries', toId: 'savings', amount: 250_000, date: '2026-12-14', note: '  Leftover ' }

describe('buildTransferPair', () => {
  const [out, inn] = buildTransferPair(draft, 'me', ids, 1000)
  it('makes a transfer_out in the source and a transfer_in in the target', () => {
    expect([out.type, out.budget_id, out.id]).toEqual(['transfer_out', 'groceries', 'o1'])
    expect([inn.type, inn.budget_id, inn.id]).toEqual(['transfer_in', 'savings', 'i1'])
  })
  it('gives both halves the same transfer id, amount, date, note and stamp, and no category', () => {
    for (const k of ['transfer_id', 'amount', 'date', 'note', 'updated_at', 'created_by', 'category_id', 'deleted_at'] as const) {
      expect(out[k]).toEqual(inn[k])
    }
    expect(out.transfer_id).toBe('t1')
    expect(out.note).toBe('Leftover')
    expect(out.category_id).toBeNull()
  })
  it('refuses a move into the same budget or of nothing', () => {
    expect(() => buildTransferPair({ ...draft, toId: 'groceries' }, 'me', ids, 1)).toThrow('two different budgets')
    expect(() => buildTransferPair({ ...draft, amount: 0 }, 'me', ids, 1)).toThrow('above zero')
    expect(transferProblem({ ...draft, amount: 1.5 })).toMatch('above zero')
    expect(transferProblem(draft)).toBeNull()
  })
})

describe('pairs', () => {
  const [out, inn] = buildTransferPair(draft, 'me', ids, 1000)
  it('finds both halves from either one, out first', () => {
    expect(pairOf([inn, out], inn)?.map((t) => t.id)).toEqual(['o1', 'i1'])
    expect(pairOf([inn], inn)).toBeNull()
  })
  it('deletes both halves with the same deleted_at and a newer stamp', () => {
    const [dOut, dIn] = deletedPair([{ ...out, updated_at: 5000 }, inn], '2026-12-15T00:00:00.000Z', 2000)
    expect(dOut.deleted_at).toBe('2026-12-15T00:00:00.000Z')
    expect(dIn.deleted_at).toBe(dOut.deleted_at)
    expect(dOut.updated_at).toBe(5001)
    expect(dIn.updated_at).toBe(2000)
    expect(dIn.transfer_id).toBe(dOut.transfer_id)
  })
})
