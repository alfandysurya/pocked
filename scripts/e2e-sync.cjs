// Browser check for M2 sync (offline write, Realtime, conflicts, undo, account switch).
// Needs the local Supabase stack and `npx vite --port 5174`; run: node scripts/e2e-sync.cjs
const { chromium } = require('playwright')
const { execSync } = require('child_process')
const BASE = 'http://localhost:5174'
const OUT = '/mnt/project-files/screens/sync/'
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim()
const shot = (page, n) => page.screenshot({ path: `${OUT}${n}.png`, fullPage: true })
const step = (s) => console.log('STEP', s)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function code(email, seen) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=to:${email}`)).json()
    const m0 = (r.messages || []).find((m) => !seen.has(m.ID))
    if (m0) {
      const m = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${m0.ID}`)).json()
      const c = (m.Text || m.HTML).match(/\b(\d{6})\b/)
      await fetch('http://127.0.0.1:54324/api/v1/messages', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ IDs: [m0.ID] }) })
      if (c) return c[1]
    }
    await sleep(500)
  }
  throw new Error('no code for ' + email)
}
async function seenIds(email) {
  const r = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=to:${email}`)).json()
  return new Set((r.messages || []).map((m) => m.ID))
}
async function signIn(page, email) {
  await page.getByLabel('Email').fill(email)
  const seen = await seenIds(email)
  await page.getByRole('button', { name: 'Email me a sign-in code' }).click()
  await page.getByLabel('Code').fill(await code(email, seen))
  await page.getByRole('button', { name: 'Sign in' }).click()
}
async function login(browser, email, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log('PAGEERROR', email, e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to (load|fetch)|ERR_INTERNET|net::/.test(m.text())) console.log('CONSOLE', email, m.text()) })
  await page.goto(BASE)
  await signIn(page, email)
  await page.getByRole('heading', { name: 'Home' }).waitFor()
  return { ctx, page }
}
const upToDate = (p) => p.getByText('Up to date').waitFor({ timeout: 20000 })

async function createBudget(p, name, amount) {
  await p.goto(BASE + '/budgets/new')
  await p.getByLabel('Name').fill(name)
  await p.getByLabel('Amount each period').fill(amount)
  await p.getByRole('button', { name: 'Create budget' }).click()
  await p.getByRole('heading', { name }).waitFor()
  return p.url().split('/budgets/')[1]
}
async function addExpense(p, budget, amount, note) {
  await p.goto(BASE + '/tx/new?type=expense')
  await p.getByLabel('Amount').fill(amount)
  await p.getByRole('radiogroup', { name: 'Budget' }).getByRole('radio', { name: budget }).click()
  await p.getByRole('radiogroup', { name: 'Category' }).getByRole('radio').first().click()
  await p.getByLabel('Note (optional)').fill(note)
  await p.getByRole('button', { name: 'Add expense' }).click()
  await p.waitForURL((u) => !u.pathname.startsWith('/tx/new'))
}
// Client-side navigation keeps the app (and its sync loop) alive while offline
async function nav(p, path) {
  await p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')) }, path)
}

;(async () => {
  // Fresh start for the two test accounts
  sql(`delete from transactions where budget_id in (select id from budgets where owner_id in (select user_id from profiles where email in ('sync-a@test.dev','sync-b@test.dev')))`)
  sql(`delete from carries where budget_id in (select id from budgets where owner_id in (select user_id from profiles where email in ('sync-a@test.dev','sync-b@test.dev')))`)
  sql(`update budgets set move_to_budget_id = null where owner_id in (select user_id from profiles where email in ('sync-a@test.dev','sync-b@test.dev'))`)
  sql(`delete from budgets where owner_id in (select user_id from profiles where email in ('sync-a@test.dev','sync-b@test.dev'))`)
  sql(`delete from notices where user_id in (select user_id from profiles where email in ('sync-a@test.dev','sync-b@test.dev'))`)

  const browser = await chromium.launch()
  const A = await login(browser, 'sync-a@test.dev')
  const a = A.page
  step('A signed in')
  const groceries = await createBudget(a, 'Groceries', '2jt')
  const holiday = await createBudget(a, 'Holiday', '3jt')
  await nav(a, '/')
  await upToDate(a)
  for (const id of [groceries, holiday]) {
    await a.goto(`${BASE}/budgets/${id}/members`)
    await a.getByLabel('Their email').fill('sync-b@test.dev')
    await a.getByRole('button', { name: 'Invite' }).click()
    await a.getByText('Invite saved').waitFor()
  }
  step('budgets created and B invited')

  const B = await login(browser, 'sync-b@test.dev')
  const b = B.page
  await b.getByText('Groceries').first().waitFor({ timeout: 15000 })
  await nav(b, '/tx')
  await b.getByRole('heading', { name: 'Expenses' }).waitFor()
  step('B sees shared budgets')

  // 1. Offline expense on A
  await a.goto(BASE + '/')
  await upToDate(a)
  await A.ctx.setOffline(true)
  await a.getByText('Offline').waitFor()
  await nav(a, '/tx/new?type=expense')
  await a.getByLabel('Amount').fill('85.000')
  await a.getByRole('radiogroup', { name: 'Budget' }).getByRole('radio', { name: 'Groceries' }).click()
  await a.getByRole('radiogroup', { name: 'Category' }).getByRole('radio').first().click()
  await a.getByLabel('Note (optional)').fill('Offline lunch')
  await a.getByRole('button', { name: 'Add expense' }).click()
  await a.waitForURL((u) => !u.pathname.startsWith('/tx/new'))
  await nav(a, '/')
  await a.getByText('Offline · 1 change waiting to sync').waitFor()
  await a.getByText('Rp 85.000').first().waitFor()
  await shot(a, '01-offline-home-pending')
  const inDbBefore = sql(`select count(*) from transactions where note = 'Offline lunch'`)
  console.log('CHECK offline row in DB before reconnect (want 0):', inDbBefore)
  await a.goto(BASE + '/budgets/' + groceries + '/members').catch(() => {})
  step('offline expense queued')

  // Online again: it syncs; B sees it through Realtime without reloading
  await A.ctx.setOffline(false)
  await a.goto(BASE + '/')
  await upToDate(a)
  console.log('CHECK row in DB after reconnect (want 1):', sql(`select count(*) from transactions where note = 'Offline lunch'`))
  const t0 = Date.now()
  await b.getByText('Offline lunch').waitFor({ timeout: 15000 })
  console.log('CHECK B saw it after', Date.now() - t0, 'ms')
  await shot(b, '02-second-device-sees-it')
  step('synced and seen by B')

  // 2. Offline-only actions are disabled
  await a.goto(`${BASE}/budgets/${groceries}/members`)
  await a.getByLabel('Their email').waitFor()
  await A.ctx.setOffline(true)
  await a.getByText('Needs a connection. You are offline.').first().waitFor()
  await a.getByLabel('Their email').fill('someone@test.dev')
  await shot(a, '03-members-offline-disabled')
  console.log('CHECK invite button disabled offline:', await a.getByRole('button', { name: 'Invite' }).isDisabled())
  await A.ctx.setOffline(false)

  // 3. FR-2.17: B adds an expense offline to Holiday while A archives it
  await nav(b, '/')
  await upToDate(b)
  await B.ctx.setOffline(true)
  await nav(b, '/tx/new?type=expense')
  await b.getByLabel('Amount').fill('120rb')
  await b.getByRole('radiogroup', { name: 'Budget' }).getByRole('radio', { name: 'Holiday' }).click()
  await b.getByRole('radiogroup', { name: 'Category' }).getByRole('radio').first().click()
  await b.getByLabel('Note (optional)').fill('Beach snacks')
  await b.getByRole('button', { name: 'Add expense' }).click()
  await b.waitForURL((u) => !u.pathname.startsWith('/tx/new'))
  step('B queued an expense for Holiday offline')
  await a.goto(`${BASE}/budgets/${holiday}/archive`)
  await a.getByRole('button', { name: 'Archive budget' }).click()
  await a.waitForURL(BASE + '/')
  step('A archived Holiday')
  await nav(b, '/')
  await B.ctx.setOffline(false)
  await b.getByText(/could not be saved/).waitFor({ timeout: 20000 })
  await shot(b, '04-home-conflict-banner')
  await b.getByRole('link', { name: 'Review' }).click()
  await b.getByText('Holiday was archived').waitFor()
  await shot(b, '05-conflicts-archived')
  await b.getByRole('button', { name: 'Move to Groceries' }).click()
  await b.getByText('Nothing to sort out').waitFor()
  await sleep(2500)
  console.log('CHECK Beach snacks rows in DB (want 1, budget Groceries):', sql(`select b.name from transactions t join budgets b on b.id=t.budget_id where t.note = 'Beach snacks'`))
  step('conflict resolved')

  // 4. Delete with Undo
  await a.goto(BASE + '/tx')
  await a.getByText('Offline lunch').click()
  await a.getByRole('button', { name: 'Delete' }).click()
  await a.getByText('Expense deleted').waitFor()
  await shot(a, '06-delete-undo-toast')
  await a.getByRole('button', { name: 'Undo' }).click()
  await a.getByText('Offline lunch').waitFor()
  await sleep(2500)
  console.log('CHECK after undo deleted_at (want empty):', JSON.stringify(sql(`select coalesce(deleted_at::text,'') from transactions where note = 'Offline lunch'`)))
  step('undo works')

  // 5. Another account signs in over unsynced changes
  await a.route('**/rest/v1/rpc/push_changes', (r) => r.abort())
  await addExpense(a, 'Groceries', '10000', 'Never synced')
  await nav(a, '/')
  await a.getByText(/1 change waiting to sync/).waitFor()
  await a.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('sb-')) localStorage.removeItem(k) })
  await a.unroute('**/rest/v1/rpc/push_changes')
  await a.reload()
  await signIn(a, 'sync-b@test.dev')
  await a.getByText(/Discard 1 unsynced change/).waitFor()
  await shot(a, '07-switch-account-warning')
  await a.getByRole('button', { name: 'Discard and continue' }).click()
  await a.getByRole('heading', { name: 'Home' }).waitFor()
  step('account switch warning shown and confirmed')

  // Desktop view of Home with pending changes and a conflict
  const D = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, storageState: await B.ctx.storageState() })
  const d = await D.newPage()
  await d.goto(BASE + '/')
  await upToDate(d)
  await d.evaluate(async () => {
    const req = indexedDB.open('pocked')
    await new Promise((res) => { req.onsuccess = res })
    const tx = req.result.transaction('conflicts', 'readwrite')
    tx.objectStore('conflicts').add({ table: 'transactions', reason: 'removed', budget_id: 'x', budget_name: 'Household', at: Date.now(),
      row: { id: 'demo', budget_id: 'x', type: 'expense', category_id: null, amount: 45000, date: '2026-12-12', note: 'Laundry', transfer_id: null, created_by: 'x', deleted_at: null, updated_at: 1 } })
    await new Promise((res) => { tx.oncomplete = res })
  })
  await d.reload()
  await d.getByText(/could not be saved/).waitFor()
  // Lazy routes are precached by the service worker in production; the dev server is not, so open it online
  await d.getByRole('link', { name: 'Review' }).click()
  await d.getByText('You were removed from Household').waitFor()
  await shot(d, '09-desktop-conflicts-removed')
  await nav(d, '/')
  await D.setOffline(true)
  await nav(d, '/tx/new?type=expense')
  await d.getByLabel('Amount').fill('32.500')
  await d.getByRole('radiogroup', { name: 'Category' }).getByRole('radio').first().click()
  await d.getByLabel('Note (optional)').fill('Coffee beans')
  await d.getByRole('button', { name: 'Add expense' }).click()
  await d.waitForURL((u) => !u.pathname.startsWith('/tx/new'))
  await nav(d, '/')
  await d.getByText(/1 change waiting to sync/).waitFor()
  await shot(d, '08-desktop-home-offline-banner')
  await D.setOffline(false)
  await nav(d, '/')
  await upToDate(d)
  console.log('CHECK desktop offline expense synced (want 1):', sql(`select count(*) from transactions where note = 'Coffee beans'`))
  await browser.close()
  console.log('DONE')
})().catch((e) => { console.error('FAIL', e); process.exit(1) })
