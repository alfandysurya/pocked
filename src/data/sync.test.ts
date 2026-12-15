import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: rpc() and from(...).select().eq().maybeSingle() are scripted per test
const h = vi.hoisted(() => {
  const state = {
    rpc: (() => Promise.resolve({ data: null, error: null })) as (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>,
    rows: {} as Record<string, Record<string, unknown> | null>,
  }
  const from = (table: string) => {
    const filters: string[] = []
    const q = {
      select: () => q,
      eq: (_c: string, v: unknown) => { filters.push(String(v)); return q },
      maybeSingle: () => Promise.resolve({ data: state.rows[`${table}:${filters.join(':')}`] ?? null, error: null }),
    }
    return q
  }
  const client = {
    rpc: vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>>((fn, args) => state.rpc(fn, args)),
    from, channel: vi.fn<() => void>(), removeChannel: vi.fn<() => void>(),
  }
  return { state, client }
})
vi.mock('./supabase', () => ({ supabase: h.client, supabaseConfigured: true, requireSupabase: () => h.client }))

import { db } from './db'
import { write } from './outbox'
import { applyPushResult, backoffDelay, syncNow } from './sync'
import { useSession } from './session'

const tx = (id: string, extra: Record<string, unknown> = {}) => ({
  id, budget_id: 'b1', type: 'expense', category_id: 'c1', amount: 1000, date: '2026-12-01', note: null,
  transfer_id: null, created_by: 'me', deleted_at: null, updated_at: 0, ...extra,
})
const emptyPull = { data: { rows: [], watermark: '1' }, error: null }

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  useSession.setState({ userId: 'me', syncError: null })
  h.state.rows = {}
  h.state.rpc = () => Promise.resolve(emptyPull)
  h.client.rpc.mockClear()
})

describe('applyPushResult', () => {
  it('deletes applied entries and resolves each rejection', async () => {
    await db.budgets.bulkPut([
      { id: 'b1', owner_id: 'other', name: 'Holiday', archived_at: null, updated_at: 1 },
      { id: 'b2', owner_id: 'other', name: 'Household', archived_at: null, updated_at: 1 },
    ])
    await write('transactions', tx('ok'))
    await write('transactions', tx('stale'))
    await write('transactions', tx('arch'))
    await write('transactions', tx('gone', { budget_id: 'b2' }))
    await write('budgets', { id: 'b11', owner_id: 'me', name: 'Eleventh', archived_at: null, updated_at: 0 })
    await write('budget_amounts', { id: 'a11', budget_id: 'b11', amount: 5, updated_at: 0 })
    // Server: Holiday is archived; the user was removed from Household
    h.state.rows['budgets:b1'] = { id: 'b1', name: 'Holiday', archived_at: '2026-12-10T00:00:00Z' }
    h.state.rows['budget_members:b1:me'] = { removed_at: null }
    h.state.rows['budget_members:b2:me'] = { removed_at: '2026-12-10T00:00:00Z' }
    const batch = await db.outbox.orderBy('seq').toArray()
    await applyPushResult(batch, { applied: 1, rejected: [
      { table: 'transactions', id: 'stale', reason: 'stale', server_row: tx('stale', { amount: 42, updated_at: 99999999999999 }) },
      { table: 'transactions', id: 'arch', reason: 'new row violates row-level security policy for table "transactions"', server_row: null },
      { table: 'transactions', id: 'gone', reason: 'new row violates row-level security policy for table "transactions"', server_row: null },
      { table: 'budgets', id: 'b11', reason: 'budget_cap', server_row: null },
      { table: 'budget_amounts', id: 'a11', reason: 'new row violates row-level security policy for table "budget_amounts"', server_row: null },
    ] }, 'me')

    expect(await db.outbox.count()).toBe(0)
    expect((await db.transactions.get('ok'))?.amount).toBe(1000)
    expect((await db.transactions.get('stale'))?.amount).toBe(42)
    // The refused insert is no longer shown in the archived budget; it waits in conflicts
    expect(await db.transactions.get('arch')).toBeUndefined()
    const cs = await db.conflicts.toArray()
    const by = (id: string) => cs.find((c) => c.row.id === id)
    expect(by('arch')).toMatchObject({ reason: 'archived', budget_name: 'Holiday' })
    expect(by('gone')).toMatchObject({ reason: 'removed', budget_name: 'Household' })
    // The budget over the cap stays on the device with its rows, marked as held
    expect(by('b11')).toMatchObject({ reason: 'budget_cap', table: 'budgets' })
    expect(by('a11')).toMatchObject({ reason: 'budget_cap', budget_id: 'b11' })
    expect(await db.budgets.get('b11')).toBeTruthy()
    expect(await db.budget_amounts.get('a11')).toBeTruthy()
  })

  it('keeps a newer local edit made while the push was in flight', async () => {
    await write('transactions', tx('t1'))
    const batch = await db.outbox.toArray()
    await write('transactions', tx('t1', { amount: 5 }))
    await applyPushResult(batch, { applied: 0, rejected: [{ table: 'transactions', id: 't1', reason: 'stale', server_row: tx('t1', { amount: 1 }) }] }, 'me')
    expect((await db.transactions.get('t1'))?.amount).toBe(5)
    expect(await db.outbox.count()).toBe(1)
  })
})

describe('syncNow', () => {
  it('pushes the outbox in seq order, then pulls', async () => {
    await write('transactions', tx('a'))
    await write('transactions', tx('b'))
    await write('categories', { id: 'c9', owner_id: 'me', name: 'Snacks', updated_at: 0 })
    const calls: string[] = []
    let pushed: unknown = null
    h.state.rpc = (fn, args) => {
      calls.push(fn)
      if (fn !== 'push_changes') return Promise.resolve(emptyPull)
      pushed = args.rows
      return Promise.resolve({ data: { applied: 3, rejected: [] }, error: null })
    }
    await syncNow()
    expect(calls[0]).toBe('push_changes')
    expect((pushed as { row: { id: string } }[]).map((r) => r.row.id)).toEqual(['a', 'b', 'c9'])
    expect(calls.filter((c) => c === 'pull_changes').length).toBeGreaterThanOrEqual(11)
    expect(await db.outbox.count()).toBe(0)
    expect(useSession.getState().syncError).toBeNull()
  })

  it('a pull does not overwrite a row edited again while syncing', async () => {
    await write('transactions', tx('t1', { amount: 100 }))
    h.state.rpc = async (fn, args) => {
      if (fn === 'push_changes') {
        // The person edits the row while the first version is on its way
        await write('transactions', tx('t1', { amount: 300 }))
        return { data: { applied: 1, rejected: [] }, error: null }
      }
      if (fn === 'pull_changes' && args.tbl === 'transactions') {
        return { data: { rows: [tx('t1', { amount: 100, updated_at: 1 })], watermark: '1' }, error: null }
      }
      return emptyPull
    }
    await syncNow()
    expect((await db.transactions.get('t1'))?.amount).toBe(300)
    expect(await db.outbox.count()).toBe(1)
  })

  it('keeps the outbox and reports an error when the network fails', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await write('transactions', tx('a'))
      h.state.rpc = () => Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } })
      await syncNow()
      expect(await db.outbox.count()).toBe(1)
      expect(useSession.getState().syncError).toMatch(/connection/i)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('backoff', () => {
  it('doubles from 2 s up to 5 minutes', () => {
    expect([0, 1, 2, 3].map(backoffDelay)).toEqual([2000, 4000, 8000, 16000])
    expect(backoffDelay(20)).toBe(300_000)
  })
})
