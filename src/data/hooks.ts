// Screens read only through these hooks over Dexie, so they re-render after every write or pull.
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { useSession } from './session'
import { rulesOf } from './sync'
import type { Budget, BudgetAmount, BudgetInvite, BudgetMember, BudgetPayday, Carry, Category, CategoryType, Income, Notice, Permissions, PrivilegeKey, Profile, Subscription, Transaction } from './types'
import type { BudgetInput } from '../domain/summary'

export type Ledger = {
  me: string | null
  /** Budgets the user is an active member of, archived ones included. */
  budgets: Budget[]
  byId: Map<string, Budget>
  members: BudgetMember[]
  myMembership: Map<string, BudgetMember>
  profiles: Map<string, Profile>
  categories: Category[]
  invites: BudgetInvite[]
  notices: Notice[]
  transactions: Transaction[]
  /** Subscriptions in the user's budgets; ended ones (deleted_at) too, since their past charges still show. */
  subscriptions: Subscription[]
  /** Recorded charges by `${subscription id}:${charge date}`, deleted ones too: those count as dealt with. */
  charges: Map<string, Transaction>
  paydays: BudgetPayday[]
  amounts: BudgetAmount[]
  inputs: Map<string, BudgetInput>
  /** The user's own income rows (plan view), deleted ones left out. */
  incomes: Income[]
  /** Period-end entries (carries rows) visible to the user, deleted ones left out. */
  carries: Carry[]
}

const all = <T,>(t: string) => db.table(t).toArray() as Promise<T[]>

async function loadLedger(me: string | null): Promise<Ledger> {
  const [members, budgets, profiles, categories, invites, notices, transactions, paydays, amounts, carries, incomes, subscriptions] = await Promise.all([
    all<BudgetMember>('budget_members'), all<Budget>('budgets'), all<Profile>('profiles'), all<Category>('categories'),
    all<BudgetInvite>('budget_invites'), all<Notice>('notices'), all<Transaction>('transactions'),
    all<BudgetPayday>('budget_paydays'), all<BudgetAmount>('budget_amounts'), all<Carry>('carries'),
    all<Income>('incomes'), all<Subscription>('subscriptions'),
  ])
  const myMembership = new Map(members.filter((m) => m.user_id === me && !m.removed_at).map((m) => [m.budget_id, m]))
  const mine = budgets.filter((b) => myMembership.has(b.id) && !b.deleted_at).sort((a, b) => a.name.localeCompare(b.name))
  const inputs = new Map<string, BudgetInput>()
  for (const b of mine) {
    const rules = rulesOf(paydays.filter((p) => p.budget_id === b.id))
    if (!rules.length) continue
    inputs.set(b.id, {
      id: b.id, firstPeriodStart: b.first_period_start, endRule: b.end_rule, rules, endsOn: b.ends_on,
      amounts: amounts.filter((a) => a.budget_id === b.id),
      transactions: transactions.filter((t) => t.budget_id === b.id),
      carries: carries.filter((c) => c.budget_id === b.id || c.to_budget_id === b.id),
    })
  }
  const byId = new Map(mine.map((b) => [b.id, b]))
  return {
    me, budgets: mine, byId, members, myMembership,
    profiles: new Map(profiles.map((p) => [p.user_id, p])),
    categories: categories.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)),
    invites, notices: notices.filter((n) => n.user_id === me),
    transactions: transactions.filter((t) => !t.deleted_at && myMembership.has(t.budget_id)),
    subscriptions: subscriptions.filter((s) => byId.has(s.budget_id)),
    charges: new Map(transactions.flatMap((t) => (t.subscription_id && byId.has(t.budget_id) ? [[`${t.subscription_id}:${t.charge_on}`, t] as const] : []))),
    paydays, amounts, inputs,
    incomes: incomes.filter((i) => i.user_id === me && !i.deleted_at),
    carries: carries.filter((c) => !c.deleted_at),
  }
}

/** Everything the screens need, or undefined while Dexie loads. */
export function useLedger(): Ledger | undefined {
  const me = useSession((s) => s.userId)
  return useLiveQuery(() => loadLedger(me), [me])
}

/** Whether the user holds a privilege in a budget (owners hold all; archived budgets allow nothing). */
export function can(l: Ledger, budgetId: string, perm: PrivilegeKey): boolean {
  const b = l.byId.get(budgetId)
  const m = l.myMembership.get(budgetId)
  if (!b || !m || b.archived_at) return false
  return m.role === 'owner' || Boolean((m.permissions as Permissions)[perm])
}

export const isOwner = (l: Ledger, budgetId: string) => l.byId.get(budgetId)?.owner_id === l.me

/** Active categories of one list; shared budgets use their owner's lists. */
export function categoriesOf(l: Ledger, ownerId: string, type: CategoryType, includeArchived = false): Category[] {
  return l.categories.filter((c) => c.owner_id === ownerId && c.type === type && (includeArchived || !c.archived_at))
}

/** Active members of a budget, owner first. */
export function membersOf(l: Ledger, budgetId: string): BudgetMember[] {
  return l.members.filter((m) => m.budget_id === budgetId && !m.removed_at)
    .sort((a, b) => (a.role === b.role ? a.joined_at.localeCompare(b.joined_at) : a.role === 'owner' ? -1 : 1))
}

export const nameOf = (l: Ledger, userId: string) => {
  if (userId === l.me) return 'You'
  const p = l.profiles.get(userId)
  return p?.display_name || p?.email?.split('@')[0] || 'Former member'
}
