// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, jakartaToday, type Db, type Deps, type NewTx } from './server'

const RES = 'https://ref.supabase.co/functions/v1/mcp'
const budgets = [
  { id: 'b1', name: 'Food', owner_id: 'me', goal_amount: null, archived_at: null },
  { id: 'b2', name: 'Household', owner_id: 'partner', goal_amount: null, archived_at: null },
  { id: 'b3', name: 'Old', owner_id: 'me', goal_amount: null, archived_at: '2026-01-01' },
]
const categories = [
  { id: 'c1', owner_id: 'me', type: 'expense' as const, name: 'Lunch' },
  { id: 'c2', owner_id: 'me', type: 'topup' as const, name: 'Salary' },
  { id: 'c3', owner_id: 'partner', type: 'expense' as const, name: 'Groceries' },
]

function setup() {
  const inserted: NewTx[] = []
  const db: Db = {
    summary: async (d) => ({ today: d, budgets: [] }),
    budgets: async () => budgets,
    categories: async (owners) => categories.filter((c) => owners.includes(c.owner_id)),
    transactions: async () => [{ id: 't1', budget_id: 'b1', type: 'expense', category_id: 'c1', amount: 45000, date: '2026-12-15', note: null, created_by: 'me' }],
    insertTx: async (r) => { inserted.push(r) },
    deleteTx: async (id) => id === 't1',
  }
  const deps: Deps = {
    resource: RES, issuer: 'https://ref.supabase.co/auth/v1',
    verify: async (t) => (t === 'good' ? 'me' : null),
    db: () => db,
    now: () => new Date('2026-12-15T20:00:00Z'), // 03:00 on the 16th in Jakarta
    uuid: () => 'new-id',
  }
  const rpc = async (method: string, params?: unknown, token = 'good') => {
    const res = await handle(new Request(RES, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }), deps)
    return res.json()
  }
  const call = async (name: string, args: unknown) => (await rpc('tools/call', { name, arguments: args })).result
  return { deps, rpc, call, inserted }
}

describe('MCP server', () => {
  it('challenges requests without a valid token, pointing at its metadata', async () => {
    const { deps } = setup()
    for (const headers of [{}, { Authorization: 'Bearer bad' }]) {
      const res = await handle(new Request(RES, { method: 'POST', headers, body: '{}' }), deps)
      expect(res.status).toBe(401)
      expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${RES}/.well-known/oauth-protected-resource"`)
    }
    const meta = await (await handle(new Request(`${RES}/.well-known/oauth-protected-resource`), deps)).json()
    expect(meta).toMatchObject({ resource: RES, authorization_servers: ['https://ref.supabase.co/auth/v1'] })
  })

  it('initializes and lists tools', async () => {
    const { rpc } = setup()
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    expect(init.result.protocolVersion).toBe('2025-06-18')
    const list = await rpc('tools/list')
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(
      ['get_budget_summary', 'list_budgets', 'list_transactions', 'add_expense', 'add_topup', 'delete_transaction'])
  })

  it('answers notifications with 202 and no body', async () => {
    const { deps } = setup()
    const res = await handle(new Request(RES, { method: 'POST', headers: { Authorization: 'Bearer good' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), deps)
    expect(res.status).toBe(202)
  })

  it('lists active budgets with their owner’s categories', async () => {
    const { call } = setup()
    const r = await call('list_budgets', {})
    expect(r.structuredContent.budgets).toEqual([
      { id: 'b1', name: 'Food', kind: 'budget', expense_categories: ['Lunch'], topup_categories: ['Salary'] },
      { id: 'b2', name: 'Household', kind: 'budget', expense_categories: ['Groceries'], topup_categories: [] },
    ])
  })

  it('adds an expense by names, dated today in Jakarta', async () => {
    const { call, inserted } = setup()
    const r = await call('add_expense', { amount: 45000, budget: 'food', category: 'lunch', note: ' nasi padang ' })
    expect(r.isError).toBeUndefined()
    expect(inserted).toEqual([{ id: 'new-id', budget_id: 'b1', type: 'expense', category_id: 'c1', amount: 45000, date: '2026-12-16', note: 'nasi padang' }])
  })

  it('uses the shared budget owner’s categories and refuses others', async () => {
    const { call, inserted } = setup()
    expect((await call('add_expense', { amount: 1000, budget: 'Household', category: 'Groceries' })).isError).toBeUndefined()
    const bad = await call('add_expense', { amount: 1000, budget: 'Household', category: 'Lunch' })
    expect(bad.isError).toBe(true)
    expect(bad.content[0].text).toContain('Choices: Groceries')
    expect(inserted).toHaveLength(1)
  })

  it('rejects bad amounts, archived budgets and bad dates', async () => {
    const { call, inserted } = setup()
    for (const args of [
      { amount: 0, budget: 'Food', category: 'Lunch' },
      { amount: 1.5, budget: 'Food', category: 'Lunch' },
      { amount: 1000, budget: 'Old', category: 'Lunch' },
      { amount: 1000, budget: 'Food', category: 'Lunch', date: '15/12/2026' },
    ]) expect((await call('add_expense', args)).isError).toBe(true)
    expect(inserted).toHaveLength(0)
  })

  it('lists records with names and deletes by id', async () => {
    const { call } = setup()
    const r = await call('list_transactions', { budget: 'Food' })
    expect(r.structuredContent).toMatchObject({ from: '2026-12-01', to: '2026-12-16', transactions: [{ id: 't1', budget: 'Food', category: 'Lunch', amount: 45000 }] })
    expect((await call('delete_transaction', { id: 't1' })).structuredContent).toEqual({ deleted: 't1' })
    expect((await call('delete_transaction', { id: 'nope' })).isError).toBe(true)
  })

  it('works out the Jakarta date', () => {
    expect(jakartaToday(new Date('2026-12-15T16:59:00Z'))).toBe('2026-12-15')
    expect(jakartaToday(new Date('2026-12-15T17:00:00Z'))).toBe('2026-12-16')
  })
})
