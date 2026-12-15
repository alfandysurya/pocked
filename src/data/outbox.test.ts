import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from './db'
import { putPulled, requeue, write, writeMany, writeTransfer } from './outbox'
import { push } from './sync'
import { useSession } from './session'

vi.mock('./supabase', () => ({ supabase: null, supabaseConfigured: false, requireSupabase: () => { throw new Error('no') } }))

const clear = () => Promise.all(db.tables.map((t) => t.clear()))
const tx = (id: string, extra: Record<string, unknown> = {}) => ({
  id, budget_id: 'b1', type: 'expense', category_id: 'c1', amount: 1000, date: '2026-12-01', note: null,
  transfer_id: null, created_by: 'me', deleted_at: null, updated_at: 0, ...extra,
})

beforeEach(async () => { await clear(); useSession.setState({ userId: 'me' }) })
afterEach(() => vi.restoreAllMocks())

describe('write', () => {
  it('puts the row and one outbox entry in the same step', async () => {
    await write('transactions', tx('t1'))
    expect(await db.transactions.get('t1')).toMatchObject({ amount: 1000 })
    const out = await db.outbox.toArray()
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ table: 'transactions', id: 't1', attempts: 0 })
  })

  it('coalesces repeated edits of one row into the newest entry', async () => {
    await write('transactions', tx('t1'))
    await write('transactions', tx('t1', { amount: 2000 }))
    await write('transactions', tx('t2'))
    await write('transactions', tx('t1', { amount: 3000 }))
    const out = await db.outbox.orderBy('seq').toArray()
    expect(out.map((e) => e.id)).toEqual(['t2', 't1'])
    expect(out[1].row?.amount).toBe(3000)
  })

  it('stamps updated_at as max(now, old + 1) so a quick second write still wins', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(5000)
    const a = await write('transactions', tx('t1'))
    const b = await write('transactions', tx('t1', { deleted_at: 'x' }))
    const c = await write('transactions', tx('t1', { deleted_at: null, updated_at: 0 }))
    expect([a.updated_at, b.updated_at, c.updated_at]).toEqual([5000, 5001, 5002])
  })

  it('keys profiles by user_id', async () => {
    await write('profiles', { user_id: 'me', email: 'a@b.c', updated_at: 0 })
    expect((await db.outbox.toArray())[0].id).toBe('me')
  })
})

describe('transfers', () => {
  it('writeTransfer queues both halves as one transfer_pair entry', async () => {
    await writeTransfer(tx('o', { type: 'transfer_out', transfer_id: 'x' }), tx('i', { type: 'transfer_in', budget_id: 'b2', transfer_id: 'x' }))
    expect(await db.transactions.count()).toBe(2)
    const out = await db.outbox.toArray()
    expect(out).toHaveLength(1)
    expect(out[0].table).toBe('transfer_pair')
    expect(out[0].rows?.map((r) => r.id)).toEqual(['o', 'i'])
  })

  it('push() pairs transfer halves itself and refuses a lone half', async () => {
    await writeMany([
      { table: 'transactions', row: tx('i', { type: 'transfer_in', transfer_id: 'x' }) },
      { table: 'transactions', row: tx('o', { type: 'transfer_out', transfer_id: 'x' }) },
    ])
    expect((await db.outbox.toArray()).map((e) => e.table)).toEqual(['transfer_pair'])
    await expect(writeMany([{ table: 'transactions', row: tx('z', { type: 'transfer_out', transfer_id: 'y' }) }])).rejects.toThrow(/both halves/)
  })
})

describe('putPulled', () => {
  it('does not overwrite a row whose pending local edit is newer', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(9000)
    await write('transactions', tx('t1', { amount: 777 }))
    await putPulled('transactions', [tx('t1', { amount: 1, updated_at: 8000 }), tx('t2', { updated_at: 8000 })])
    expect((await db.transactions.get('t1'))?.amount).toBe(777)
    expect(await db.transactions.get('t2')).toBeTruthy()
  })

  it('takes a pulled row that is newer than the pending one', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(9000)
    await write('transactions', tx('t1', { amount: 777 }))
    await putPulled('transactions', [tx('t1', { amount: 1, updated_at: 9500 })])
    expect((await db.transactions.get('t1'))?.amount).toBe(1)
  })

  it('protects both halves of a pending transfer', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(9000)
    await writeTransfer(tx('o', { type: 'transfer_out', transfer_id: 'x', amount: 5 }), tx('i', { type: 'transfer_in', transfer_id: 'x', amount: 5 }))
    await putPulled('transactions', [tx('i', { type: 'transfer_in', amount: 1, updated_at: 10 })])
    expect((await db.transactions.get('i'))?.amount).toBe(5)
  })
})

describe('push (M1 API over the outbox)', () => {
  it('writes locally, mirrors local extras without queuing them, and resolves offline', async () => {
    await push([{ table: 'budgets', row: { id: 'b9', owner_id: 'me', name: 'Food', archived_at: null, updated_at: 0 } }],
      [{ table: 'budget_members', row: { budget_id: 'b9', user_id: 'me', role: 'owner', updated_at: 0 } }])
    expect(await db.budgets.get('b9')).toBeTruthy()
    expect(await db.budget_members.count()).toBe(1)
    expect((await db.outbox.toArray()).map((e) => e.table)).toEqual(['budgets'])
  })

  it('refuses an 11th active budget and records in an archived budget', async () => {
    await db.budgets.bulkPut(Array.from({ length: 10 }, (_, i) => ({ id: `b${i}`, owner_id: 'me', archived_at: null, updated_at: 1 })))
    await expect(push([{ table: 'budgets', row: { id: 'new', owner_id: 'me', archived_at: null, updated_at: 0 } }])).rejects.toThrow(/10 active budgets/)
    await db.budgets.put({ id: 'old', owner_id: 'me', archived_at: '2026-01-01', updated_at: 1 })
    await expect(push([{ table: 'transactions', row: tx('t1', { budget_id: 'old' }) }])).rejects.toThrow(/archived/)
    expect(await db.outbox.count()).toBe(0)
  })
})

describe('requeue', () => {
  it('puts conflicts back budgets first and drops them', async () => {
    await db.conflicts.bulkAdd([
      { table: 'transactions', row: tx('t1', { budget_id: 'nb' }) as never, reason: 'budget_cap', budget_id: 'nb', at: 1 },
      { table: 'budgets', row: { id: 'nb', owner_id: 'me', updated_at: 1 }, reason: 'budget_cap', budget_id: 'nb', at: 2 },
    ])
    await requeue(await db.conflicts.toArray())
    expect((await db.outbox.orderBy('seq').toArray()).map((e) => e.table)).toEqual(['budgets', 'transactions'])
    expect(await db.conflicts.count()).toBe(0)
  })
})
