// Budget writes. M1 sends them straight to push_changes; M2 routes the same rows through the outbox.
import { callRpc, newId, push, stamp, type PushEntry } from '../../data/sync'
import { currentUserId, today } from '../../data/session'
import type { Ledger } from '../../data/hooks'
import type { AmountScope, Budget, BudgetAmount, BudgetPayday, EndRule, Profile } from '../../data/types'
import { applyPaydayChange, type PaydayChange } from '../../domain/payday'
import { amountFor, dayAfter, firstPeriodStart } from '../../domain/summary'
import { periodFor, type PaydayRule } from '../../domain/period'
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
}

export async function createBudget(d: BudgetDraft): Promise<string> {
  const me = currentUserId()
  if (!me) throw new Error('Sign in first.')
  const rules: PaydayRule[] = [{ effectiveFrom: '2000-01-01', paydayDay: d.paydayDay, toFriday: d.toFriday }]
  const first = firstPeriodStart(today(), rules)
  const ts = stamp()
  const id = newId()
  const budget: Budget = {
    id, owner_id: me, category_id: d.categoryId, name: d.name.trim(), icon: d.icon ?? null, color: d.color ?? null,
    first_period_start: first, end_rule: d.goalAmount ? 'carry' : d.endRule, move_to_budget_id: d.endRule === 'move' && !d.goalAmount ? d.moveTo : null,
    archived_at: null, updated_at: ts, goal_amount: d.goalAmount ?? null, goal_date: d.goalAmount ? d.goalDate ?? null : null,
  }
  const payday: BudgetPayday = { id: newId(), budget_id: id, effective_from: first, payday_day: d.paydayDay, to_friday: d.toFriday, deleted_at: null, updated_at: ts }
  const amount: BudgetAmount = { id: newId(), budget_id: id, period_start: first, amount: d.amount, scope: 'onward', deleted_at: null, updated_at: ts }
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
 *  (FR-2.4); a payday change takes effect from tomorrow, so past periods keep their dates. */
export async function updateBudget(l: Ledger, b: Budget, d: BudgetDraft, scope: AmountScope): Promise<void> {
  const ts = stamp()
  const entries: PushEntry[] = []
  const goal = d.goalAmount === undefined ? b.goal_amount ?? null : d.goalAmount
  const next: Budget = {
    ...b, name: d.name.trim(), category_id: d.categoryId, end_rule: goal ? 'carry' : d.endRule,
    move_to_budget_id: d.endRule === 'move' && !goal ? d.moveTo : null, updated_at: ts,
    icon: d.icon === undefined ? b.icon : d.icon, color: d.color === undefined ? b.color : d.color,
    goal_amount: goal, goal_date: goal ? (d.goalDate === undefined ? b.goal_date ?? null : d.goalDate) : null,
  }
  if (next.name !== b.name || next.category_id !== b.category_id || next.end_rule !== b.end_rule || next.move_to_budget_id !== b.move_to_budget_id
    || next.icon !== b.icon || next.color !== b.color || next.goal_amount !== (b.goal_amount ?? null) || next.goal_date !== (b.goal_date ?? null)) {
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
  const amounts = l.amounts.filter((a) => a.budget_id === b.id && !a.deleted_at)
  if (amountFor(amounts, p.start) !== d.amount) {
    const slot = amounts.find((a) => a.period_start === p.start && a.scope === scope)
    entries.push({ table: 'budget_amounts', row: { id: slot?.id ?? newId(), budget_id: b.id, period_start: p.start, amount: d.amount, scope, deleted_at: null, updated_at: ts } satisfies BudgetAmount })
    if (scope === 'onward') {
      const now = new Date().toISOString()
      for (const a of amounts) {
        if (a.period_start > p.start || (a.period_start === p.start && a.scope === 'only')) {
          entries.push({ table: 'budget_amounts', row: { ...a, deleted_at: now, updated_at: ts } })
        }
      }
    }
  }
  if (entries.length) await push(entries)
}

export const archiveBudget = (budgetId: string, remainderTo: string | null) =>
  callRpc('archive_budget', { budget_id: budgetId, remainder_to: remainderTo })

/** Deletes a budget or goal for good, for every member (owner only). */
export const deleteBudget = (budgetId: string) => callRpc('delete_budget', { budget_id: budgetId })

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
  }
  if (entries.length) await push(entries)
}
