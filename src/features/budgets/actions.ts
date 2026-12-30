// Budget writes. M1 sends them straight to push_changes; M2 routes the same rows through the outbox.
import { callRpc, newId, push, stamp, type PushEntry } from '../../data/sync'
import { currentUserId, today } from '../../data/session'
import type { Ledger } from '../../data/hooks'
import type { AmountScope, Budget, BudgetAmount, BudgetPayday, EndRule, Profile } from '../../data/types'
import { applyPaydayChange, type PaydayChange } from '../../domain/payday'
import { amountEdit, realign } from '../../domain/repeat'
import { dayAfter, firstPeriodStart } from '../../domain/summary'
import { periodFor, type PaydayRule, type Ymd } from '../../domain/period'
import { rulesOf } from '../../data/sync'

export type BudgetDraft = {
  name: string
  categoryId: string
  amount: number
  paydayDay: number
  toFriday: boolean
  endRule: EndRule
  moveTo: string | null
  icon?: string | null
  color?: string | null
  /** Savings goal: target and optional date; null for a spending budget. A goal always carries over. */
  goalAmount?: number | null
  goalDate?: string | null
  /** How it repeats: every N payday periods, and the date its last period holds (null = never ends). Absent = unchanged. */
  repeat?: { every: number; endsOn: Ymd | null }
  /** Edits only: first day of the period the new amount starts from (the current one when absent). */
  amountFrom?: Ymd
}

/** Later amount rows moved to where their periods start under the new payday: the old rows go, copies take their place,
 *  so two rows never share a start on the way. */
function realignEntries(rows: BudgetAmount[], from: PaydayRule[], to: PaydayRule[], ts: number): PushEntry[] {
  const moves = realign(rows, from, to, today())
  const now = new Date().toISOString()
  return [
    ...moves.map(({ row }) => ({ table: 'budget_amounts' as const, row: { ...row, deleted_at: now, updated_at: ts } })),
    ...moves.map(({ row, start }) => ({ table: 'budget_amounts' as const, row: { ...row, id: newId(), period_start: start, updated_at: ts } })),
  ]
}

export async function createBudget(d: BudgetDraft): Promise<string> {
  const me = currentUserId()
  if (!me) throw new Error('Sign in first.')
  const rules: PaydayRule[] = [{ effectiveFrom: '2000-01-01', paydayDay: d.paydayDay, toFriday: d.toFriday }]
  const first = firstPeriodStart(today(), rules)
  const ts = stamp()
  const id = newId()
  const every = d.goalAmount ? 1 : d.repeat?.every ?? 1
  const budget: Budget = {
    id, owner_id: me, category_id: d.categoryId, name: d.name.trim(), icon: d.icon ?? null, color: d.color ?? null,
    first_period_start: first, end_rule: d.goalAmount ? 'carry' : d.endRule, move_to_budget_id: d.endRule === 'move' && !d.goalAmount ? d.moveTo : null,
    archived_at: null, updated_at: ts, goal_amount: d.goalAmount ?? null, goal_date: d.goalAmount ? d.goalDate ?? null : null,
    ends_on: d.goalAmount ? null : d.repeat?.endsOn ?? null,
  }
  const payday: BudgetPayday = { id: newId(), budget_id: id, effective_from: first, payday_day: d.paydayDay, to_friday: d.toFriday, deleted_at: null, updated_at: ts }
  const amount: BudgetAmount = { id: newId(), budget_id: id, period_start: first, amount: d.amount, scope: 'onward', deleted_at: null, updated_at: ts,
    ...(every > 1 ? { repeat_every: every, repeat_from: first } : {}) }
  await push(
    [{ table: 'budgets', row: budget }, { table: 'budget_paydays', row: payday }, { table: 'budget_amounts', row: amount }],
    // The server adds the owner's membership; mirror it so Home shows the budget at once
    [{ table: 'budget_members', row: { budget_id: id, user_id: me, role: 'owner', permissions: {}, contribution: 0, joined_at: new Date().toISOString(), removed_at: null, updated_at: ts } }],
  )
  return id
}

/** The payday rule in force for today's period. */
export function currentRule(l: Ledger, budgetId: string): PaydayRule | null {
  const paydays = l.paydays.filter((p) => p.budget_id === budgetId && !p.deleted_at)
  const rules = rulesOf(paydays).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
  const t = today()
  return rules.filter((r) => r.effectiveFrom <= t).at(-1) ?? rules[0] ?? null
}

/** Saves an edit. Amount changes apply to this period only or this and following periods
 *  (FR-2.4), or start at a later period; a payday change takes effect from tomorrow, so past periods keep their dates. */
export async function updateBudget(l: Ledger, b: Budget, d: BudgetDraft, scope: AmountScope): Promise<void> {
  const ts = stamp()
  const entries: PushEntry[] = []
  const goal = d.goalAmount === undefined ? b.goal_amount ?? null : d.goalAmount
  const next: Budget = {
    ...b, name: d.name.trim(), category_id: d.categoryId, end_rule: goal ? 'carry' : d.endRule,
    move_to_budget_id: d.endRule === 'move' && !goal ? d.moveTo : null, updated_at: ts,
    icon: d.icon === undefined ? b.icon : d.icon, color: d.color === undefined ? b.color : d.color,
    goal_amount: goal, goal_date: goal ? (d.goalDate === undefined ? b.goal_date ?? null : d.goalDate) : null,
    ends_on: goal ? null : d.repeat ? d.repeat.endsOn : b.ends_on ?? null,
  }
  if (next.name !== b.name || next.category_id !== b.category_id || next.end_rule !== b.end_rule || next.move_to_budget_id !== b.move_to_budget_id
    || next.icon !== b.icon || next.color !== b.color || next.goal_amount !== (b.goal_amount ?? null) || next.goal_date !== (b.goal_date ?? null)
    || next.ends_on !== (b.ends_on ?? null)) {
    entries.push({ table: 'budgets', row: next })
  }

  const rule = currentRule(l, b.id)
  const paydays = l.paydays.filter((p) => p.budget_id === b.id && !p.deleted_at)
  if (rule && (rule.paydayDay !== d.paydayDay || rule.toFriday !== d.toFriday)) {
    const from = dayAfter(today())
    const existing = paydays.find((p) => p.effective_from === from)
    // Drop rules queued for later days: the newest edit decides
    for (const p of paydays) if (p.effective_from > from) entries.push({ table: 'budget_paydays', row: { ...p, deleted_at: new Date().toISOString(), updated_at: ts } })
    entries.push({ table: 'budget_paydays', row: { id: existing?.id ?? newId(), budget_id: b.id, effective_from: from, payday_day: d.paydayDay, to_friday: d.toFriday, deleted_at: null, updated_at: ts } satisfies BudgetPayday })
  }

  const rules = rulesOf(paydays)
  const p = periodFor(today(), rules)
  const amounts = l.amounts.filter((a) => a.budget_id === b.id)
  const edited = amountEdit(amounts, { current: p.start, start: d.amountFrom ?? p.start, amount: d.amount, scope, every: goal ? 1 : d.repeat?.every }, () => ({ id: newId() }), new Date().toISOString())
  const paydayRow = entries.find((e) => e.table === 'budget_paydays' && !e.row.deleted_at)?.row as BudgetPayday | undefined
  const later = new Map(amounts.map((a) => [a.id, a]))
  for (const r of edited) later.set(r.id, { ...later.get(r.id), ...r, budget_id: b.id, deleted_at: r.deleted_at ?? null, updated_at: ts } as BudgetAmount)
  // A payday change moves the starts of later periods, so amounts already set for them move along
  const moved = paydayRow
    ? realignEntries([...later.values()], rules, rulesOf([...paydays.filter((x) => x.effective_from < paydayRow.effective_from), paydayRow]), ts) : []
  const movedIds = new Set(moved.map((e) => e.row.id))
  for (const r of edited) if (!movedIds.has(r.id)) entries.push({ table: 'budget_amounts', row: later.get(r.id) as BudgetAmount })
  entries.push(...moved)
  if (entries.length) await push(entries)
}

export const archiveBudget = (budgetId: string, remainderTo: string | null) =>
  callRpc('archive_budget', { budget_id: budgetId, remainder_to: remainderTo })

/** Deletes a budget or goal for good, for every member (owner only). */
export const deleteBudget = (budgetId: string) => callRpc('delete_budget', { budget_id: budgetId })

/** Sends what an ended budget left behind to another budget. */
export const moveEnded = (budgetId: string, to: string) => callRpc('move_ended', { budget_id: budgetId, to_budget_id: to })

export const restoreBudget = (budgetId: string) => callRpc('restore_budget', { budget_id: budgetId })

/** Moves the payday of several budgets at once (Settings > Payday). Rules from tomorrow on are rewritten;
 *  a row on the same start day keeps its id, so the unique (budget, effective_from) index never clashes. */
export async function changePaydays(l: Ledger, budgetIds: string[], change: PaydayChange, profile?: Profile): Promise<void> {
  const ts = stamp()
  const now = new Date().toISOString()
  const from = dayAfter(today())
  const entries: PushEntry[] = []
  if (profile && change.kind === 'onward' && profile.default_payday_day !== change.paydayDay) {
    entries.push({ table: 'profiles', row: { ...profile, default_payday_day: change.paydayDay, updated_at: ts } })
  }
  for (const id of budgetIds) {
    const rows = l.paydays.filter((p) => p.budget_id === id && !p.deleted_at)
    if (!rows.length) continue
    const next = applyPaydayChange(rulesOf(rows), change, today()).filter((r) => r.effectiveFrom >= from)
    const reused = new Set<string>()
    for (const r of next) {
      const same = rows.find((p) => p.effective_from === r.effectiveFrom)
      if (same) reused.add(same.id)
      entries.push({ table: 'budget_paydays', row: { id: same?.id ?? newId(), budget_id: id, effective_from: r.effectiveFrom, payday_day: r.paydayDay, to_friday: r.toFriday, deleted_at: null, updated_at: ts } satisfies BudgetPayday })
    }
    for (const p of rows) if (p.effective_from >= from && !reused.has(p.id)) entries.unshift({ table: 'budget_paydays', row: { ...p, deleted_at: now, updated_at: ts } })
    entries.push(...realignEntries(l.amounts.filter((a) => a.budget_id === id), rulesOf(rows), applyPaydayChange(rulesOf(rows), change, today()), ts))
  }
  if (entries.length) await push(entries)
}
