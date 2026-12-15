// Supabase Edge Function entry for the Pockéd MCP server (see server.ts). Deploy with --no-verify-jwt: the
// server answers sign-in challenges itself and checks every token with Supabase Auth.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle, type Budget, type Category, type Db, type TxRow } from './server.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
// The address people paste into Claude. Behind the platform the request URL may differ, so build it from the project URL.
const RESOURCE = Deno.env.get('MCP_RESOURCE_URL') ?? `${SUPABASE_URL}/functions/v1/mcp`
const ISSUER = `${SUPABASE_URL}/auth/v1`

const client = (token: string) =>
  createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } })

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

export function db(token: string, userId: string): Db {
  const sb = client(token)
  return {
    summary: async (date) => must(await sb.rpc('budget_summary', date ? { today: date } : {})),
    budgets: async () => must(await sb.from('budgets').select('id,name,owner_id,goal_amount,archived_at').is('deleted_at', null).order('name')) as Budget[],
    categories: async (owners) => owners.length
      ? must(await sb.from('categories').select('id,owner_id,type,name').in('owner_id', owners).in('type', ['expense', 'topup'])
        .is('archived_at', null).order('sort')) as Category[]
      : [],
    transactions: async ({ budgetIds, from, to, type, limit }) => {
      if (!budgetIds.length) return []
      let q = sb.from('transactions').select('id,budget_id,type,category_id,amount,date,note,created_by')
        .in('budget_id', budgetIds).is('deleted_at', null).gte('date', from).lte('date', to)
      if (type) q = q.eq('type', type)
      return must(await q.order('date', { ascending: false }).order('created_at', { ascending: false }).limit(limit)) as TxRow[]
    },
    insertTx: async (row) => {
      const now = Date.now()
      must(await sb.from('transactions').insert({ ...row, created_by: userId, updated_at: now, updated_by: userId }))
    },
    deleteTx: async (id) => {
      const rows = must(await sb.from('transactions').update({ deleted_at: new Date().toISOString(), updated_at: Date.now(), updated_by: userId })
        .eq('id', id).in('type', ['expense', 'topup']).is('deleted_at', null).select('id'))
      return (rows as unknown[]).length > 0
    },
  }
}

async function verify(token: string): Promise<string | null> {
  const { data, error } = await client(token).auth.getUser(token)
  return error || !data.user ? null : data.user.id
}

if (import.meta.main) Deno.serve((req) => handle(req, { resource: RESOURCE, issuer: ISSUER, verify, db }))
