// Pockéd MCP server: lets Claude read budgets and add expenses for the signed-in person.
// Remote MCP over Streamable HTTP (stateless, JSON responses), signed in with Supabase Auth's OAuth 2.1 server.
// Every read and write runs with the person's own token, so the database's row level security decides what they
// may see and do, exactly as in the app. Pure: index.ts supplies the database (`Db`), so tests can fake it.

export type Budget = { id: string; name: string; owner_id: string; goal_amount: number | null; archived_at: string | null }
export type Category = { id: string; owner_id: string; type: 'expense' | 'topup'; name: string }
export type TxRow = {
  id: string; budget_id: string; type: string; category_id: string | null; amount: number; date: string
  note: string | null; created_by: string
}
export type NewTx = { id: string; budget_id: string; type: 'expense' | 'topup'; category_id: string; amount: number; date: string; note: string | null }

export interface Db {
  summary(date: string | null): Promise<unknown>
  budgets(): Promise<Budget[]>
  categories(ownerIds: string[]): Promise<Category[]>
  transactions(f: { budgetIds: string[]; from: string; to: string; type: string | null; limit: number }): Promise<TxRow[]>
  insertTx(row: NewTx): Promise<void>
  deleteTx(id: string): Promise<boolean>
}

export type Deps = {
  /** Public address of this function, e.g. https://<ref>.supabase.co/functions/v1/mcp */
  resource: string
  /** Supabase Auth issuer, e.g. https://<ref>.supabase.co/auth/v1 */
  issuer: string
  /** Returns the user id for a valid access token, else null. */
  verify(token: string): Promise<string | null>
  /** A database client acting as the holder of this token. */
  db(token: string, userId: string): Db
  now?: () => Date
  uuid?: () => string
}

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']
const SCOPE = 'email'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'www-authenticate',
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS, ...headers } })

/** Today in Jakarta, as YYYY-MM-DD. */
export const jakartaToday = (now: Date) => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10)
const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

class ToolError extends Error {}

const ymdProp = (what: string) => ({ type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: `${what} (YYYY-MM-DD). Defaults to today in Jakarta.` })

export const TOOLS = [
  {
    name: 'get_budget_summary',
    title: 'Budget summary',
    description: "What is left in each of the person's active budgets and savings goals this period (own and shared), with the amount available, spent and remaining in rupiah, and totals across budgets (goals excluded). Periods run from payday to payday, per budget.",
    inputSchema: { type: 'object', properties: { date: ymdProp('Any day in the period to report') }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_budgets',
    title: 'Budgets and categories',
    description: 'Active budgets and goals the person can see, each with the expense and top-up categories that can be used on it. Call this to find exact budget and category names before adding a record.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_transactions',
    title: 'Records',
    description: 'Expenses, top-ups and moves between budgets in a date range, newest first. Amounts are in rupiah.',
    inputSchema: {
      type: 'object',
      properties: {
        budget: { type: 'string', description: 'Budget name or id. All budgets when left out.' },
        from: ymdProp('First day'),
        to: ymdProp('Last day'),
        type: { type: 'string', enum: ['expense', 'topup', 'transfer_in', 'transfer_out'] },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'add_expense',
    title: 'Add expense',
    description: 'Records an expense in a budget, like the + button in the app. Use names from list_budgets.',
    inputSchema: {
      type: 'object',
      properties: {
        amount: { type: 'integer', minimum: 1, description: 'Rupiah, whole number, e.g. 45000' },
        budget: { type: 'string', description: 'Budget name or id' },
        category: { type: 'string', description: 'Expense category name or id from that budget' },
        date: ymdProp('Day of the expense'),
        note: { type: 'string', maxLength: 200 },
      },
      required: ['amount', 'budget', 'category'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'add_topup',
    title: 'Add top-up',
    description: 'Adds extra money to a budget for the current period (a top-up). Use names from list_budgets.',
    inputSchema: {
      type: 'object',
      properties: {
        amount: { type: 'integer', minimum: 1, description: 'Rupiah, whole number' },
        budget: { type: 'string', description: 'Budget name or id' },
        category: { type: 'string', description: 'Top-up category name or id from that budget' },
        date: ymdProp('Day of the top-up'),
        note: { type: 'string', maxLength: 200 },
      },
      required: ['amount', 'budget', 'category'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'delete_transaction',
    title: 'Delete record',
    description: 'Deletes an expense or top-up by id (from list_transactions or an add result), for example to undo a mistake.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
] as const

function pick<T extends { id: string; name: string }>(items: T[], ref: unknown, what: string): T {
  if (typeof ref !== 'string' || !ref.trim()) throw new ToolError(`Give the ${what} name.`)
  const r = ref.trim().toLowerCase()
  const byId = items.find((i) => i.id === ref.trim())
  if (byId) return byId
  const exact = items.filter((i) => i.name.toLowerCase() === r)
  if (exact.length === 1) return exact[0]
  const part = exact.length ? exact : items.filter((i) => i.name.toLowerCase().includes(r))
  if (part.length === 1) return part[0]
  const names = items.map((i) => i.name).join(', ') || 'none'
  throw new ToolError(part.length ? `More than one ${what} matches "${ref}": ${part.map((i) => i.name).join(', ')}.` : `No ${what} called "${ref}". Choices: ${names}.`)
}

async function callTool(name: string, args: Record<string, unknown>, db: Db, deps: Deps): Promise<unknown> {
  const today = jakartaToday((deps.now ?? (() => new Date()))())
  const date = (v: unknown, fallback: string) => {
    if (v === undefined || v === null || v === '') return fallback
    if (!isYmd(v)) throw new ToolError('Dates are YYYY-MM-DD.')
    return v
  }
  const active = async () => (await db.budgets()).filter((b) => !b.archived_at)

  switch (name) {
    case 'get_budget_summary':
      return db.summary(args.date === undefined ? null : date(args.date, today))

    case 'list_budgets': {
      const budgets = await active()
      const cats = await db.categories([...new Set(budgets.map((b) => b.owner_id))])
      return {
        budgets: budgets.map((b) => ({
          id: b.id, name: b.name, kind: b.goal_amount ? 'goal' : 'budget',
          expense_categories: cats.filter((c) => c.owner_id === b.owner_id && c.type === 'expense').map((c) => c.name),
          topup_categories: cats.filter((c) => c.owner_id === b.owner_id && c.type === 'topup').map((c) => c.name),
        })),
      }
    }

    case 'list_transactions': {
      const budgets = await db.budgets()
      const chosen = args.budget === undefined ? budgets : [pick(budgets, args.budget, 'budget')]
      const to = date(args.to, today)
      const from = date(args.from, to.slice(0, 8) + '01')
      const limit = Math.min(100, Math.max(1, Number(args.limit ?? 30) || 30))
      const type = typeof args.type === 'string' ? args.type : null
      const rows = await db.transactions({ budgetIds: chosen.map((b) => b.id), from, to, type, limit })
      const cats = await db.categories([...new Set(chosen.map((b) => b.owner_id))])
      const nameOf = new Map(budgets.map((b) => [b.id, b.name]))
      const catOf = new Map(cats.map((c) => [c.id, c.name]))
      return {
        from, to,
        transactions: rows.map((t) => ({
          id: t.id, date: t.date, type: t.type, amount: t.amount, budget: nameOf.get(t.budget_id) ?? t.budget_id,
          category: t.category_id ? catOf.get(t.category_id) ?? null : null, note: t.note,
        })),
      }
    }

    case 'add_expense':
    case 'add_topup': {
      const type = name === 'add_expense' ? 'expense' : 'topup'
      const amount = args.amount
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 999_999_999_999_999) {
        throw new ToolError('The amount is a whole number of rupiah, above 0.')
      }
      const budget = pick(await active(), args.budget, 'budget')
      const cats = (await db.categories([budget.owner_id])).filter((c) => c.type === type)
      const category = pick(cats, args.category, `${type === 'expense' ? 'expense' : 'top-up'} category`)
      const note = typeof args.note === 'string' && args.note.trim() ? args.note.trim().slice(0, 200) : null
      const row: NewTx = {
        id: (deps.uuid ?? (() => crypto.randomUUID()))(), budget_id: budget.id, type, category_id: category.id,
        amount, date: date(args.date, today), note,
      }
      await db.insertTx(row)
      return { added: { id: row.id, type, amount, budget: budget.name, category: category.name, date: row.date, note } }
    }

    case 'delete_transaction': {
      if (typeof args.id !== 'string') throw new ToolError('Give the record id.')
      if (!(await db.deleteTx(args.id))) throw new ToolError('No such record, or you may not delete it.')
      return { deleted: args.id }
    }
  }
  throw new ToolError(`Unknown tool ${name}`)
}

/** Turns database errors into a sentence Claude can relay. */
function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  if (/row-level security|42501|permission denied/i.test(m)) return 'You do not have permission to do that in this budget.'
  if (m.includes('category_mismatch')) return 'That category does not belong to this budget.'
  return m
}

type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> }

async function answer(msg: Rpc, db: Db, deps: Deps): Promise<unknown> {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id ?? null, result })
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } })
  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '')
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'pocked', title: 'Pockéd', version: '1.0.0' },
        instructions: 'Pockéd is a budgeting app in Indonesian rupiah (IDR). Budgets get an amount each pay period; expenses and top-ups are recorded against a budget and a category. Call list_budgets before adding a record to use exact names, and confirm the amount and budget with the person when unsure.',
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: TOOLS })
    case 'tools/call': {
      const name = String(msg.params?.name ?? '')
      if (!TOOLS.some((t) => t.name === name)) return fail(-32602, `Unknown tool: ${name}`)
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>
      try {
        const out = await callTool(name, args, db, deps)
        return ok({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out })
      } catch (e) {
        return ok({ content: [{ type: 'text', text: friendly(e) }], isError: true })
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`)
  }
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const url = new URL(req.url)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })

  // Protected resource metadata (RFC 9728), linked from the 401 below
  if (url.pathname.endsWith('/.well-known/oauth-protected-resource')) {
    return json({
      resource: deps.resource,
      authorization_servers: [deps.issuer],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ['header'],
      resource_name: 'Pockéd',
    })
  }

  const challenge = () => json({ error: 'unauthorized' }, 401, {
    'WWW-Authenticate': `Bearer resource_metadata="${deps.resource}/.well-known/oauth-protected-resource", scope="${SCOPE}"`,
  })
  const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return challenge()
  const userId = await deps.verify(token)
  if (!userId) return challenge()

  if (req.method === 'GET') return json({ error: 'This server sends no events; use POST.' }, 405, { Allow: 'POST' })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let body: unknown
  try { body = await req.json() } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400) }
  const db = deps.db(token, userId)
  const batch = Array.isArray(body) ? body as Rpc[] : [body as Rpc]
  const replies = []
  for (const m of batch) {
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
      replies.push({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } })
      continue
    }
    if (m.id === undefined) continue // notifications get no reply
    replies.push(await answer(m, db, deps))
  }
  if (!replies.length) return new Response(null, { status: 202, headers: CORS })
  return json(Array.isArray(body) ? replies : replies[0])
}
