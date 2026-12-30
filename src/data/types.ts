// Row shapes as Postgres stores them (snake_case). Dates are 'YYYY-MM-DD', timestamps ISO strings,
// updated_at is the client's ms clock (last write wins).
import type { Ymd } from '../domain/period'
import type { Schedule } from '../domain/schedule'

type Synced = { updated_at: number; updated_by?: string | null; server_seq?: number; server_xid?: string }

export type Profile = Synced & {
  user_id: string; email: string; display_name: string | null; avatar_url: string | null; default_payday_day: number | null
}
export type CategoryType = 'budget' | 'expense' | 'topup'
export type Category = Synced & {
  id: string; owner_id: string; type: CategoryType; name: string; color: string | null; icon: string | null
  sort: number; archived_at: string | null
}
export type EndRule = 'carry' | 'move'
export type Budget = Synced & {
  id: string; owner_id: string; category_id: string; name: string; icon: string | null; color: string | null
  first_period_start: Ymd; end_rule: EndRule; move_to_budget_id: string | null; archived_at: string | null
  /** Set when the owner deletes it (0008); it then leaves every list. */
  deleted_at?: string | null
  /** Savings goal: target amount and optional date (migration 0007). Optional: rows cached before it lack them. */
  goal_amount?: number | null; goal_date?: Ymd | null
  /** The period holding this date is its last one, then it is archived (migration 0010); null = never ends. */
  ends_on?: Ymd | null
}
export type BudgetPayday = Synced & {
  id: string; budget_id: string; effective_from: Ymd; payday_day: number; to_friday: boolean; deleted_at: string | null
}
export type Permissions = Partial<Record<PrivilegeKey, boolean>>
export type BudgetMember = Synced & {
  budget_id: string; user_id: string; role: 'owner' | 'member'; permissions: Permissions; contribution: number
  joined_at: string; removed_at: string | null
}
export type BudgetInvite = Synced & {
  id: string; budget_id: string; email: string; invited_by: string; permissions: Permissions; contribution: number
  status: 'pending' | 'accepted' | 'revoked'; created_at: string
}
export type AmountScope = 'only' | 'onward'
export type BudgetAmount = Synced & {
  id: string; budget_id: string; period_start: Ymd; amount: number; scope: AmountScope; deleted_at: string | null
  /** 'onward' rows: give the amount every Nth period, counted from the one holding repeat_from (0010); null = every period. */
  repeat_every?: number | null; repeat_from?: Ymd | null
}
export type TxType = 'expense' | 'topup' | 'transfer_out' | 'transfer_in'
export type Transaction = Synced & {
  id: string; budget_id: string; type: TxType; category_id: string | null; amount: number; date: Ymd
  note: string | null; transfer_id: string | null; created_by: string; created_at?: string; deleted_at: string | null
  /** Set on a charge of a subscription (0011), with its date in the schedule (`date` may be edited). */
  subscription_id?: string | null; charge_on?: Ymd | null
}
/** An expense that repeats (0011). The server records each charge as an expense, unless the price varies. */
export type Subscription = Synced & Schedule & {
  id: string; budget_id: string; category_id: string; name: string; icon: string | null; amount: number; varies: boolean
  ends_on: Ymd | null; paused_from: Ymd | null; created_by: string; created_at?: string; deleted_at: string | null
}
export type Carry = Synced & {
  id: string; budget_id: string; period_start: Ymd; kind: 'carry' | 'move' | 'close'; to_budget_id: string | null
  amount: number; lands_on: Ymd | null; deleted_at: string | null
}
export type Income = Synced & {
  id: string; user_id: string; period_start: Ymd; amount: number; deleted_at: string | null
}
export type Notice = Synced & {
  id: string; user_id: string; kind: 'move_fallback' | 'removed' | 'invite_at_cap' | 'ended'; budget_id: string | null
  payload: Record<string, string | number>; read_at: string | null
}

export const PRIVILEGES = [
  { key: 'add_expense', label: 'Add expenses', hint: 'Add, edit and delete their own expenses' },
  { key: 'add_topup', label: 'Add top-ups', hint: 'Add, edit and delete their own top-ups' },
  { key: 'export', label: 'Export', hint: 'Download CSV and PDF reports' },
  { key: 'edit_others', label: 'Edit everyone’s records', hint: 'Edit or delete records other members added' },
  { key: 'settings', label: 'Budget settings', hint: 'Change amount, payday, end rule and name' },
  { key: 'move_money', label: 'Move money out', hint: 'Transfer from this budget to another' },
  { key: 'manage_categories', label: 'Manage categories', hint: 'Edit your expense and top-up lists' },
  { key: 'invite', label: 'Invite', hint: 'Invite others with at most their own privileges' },
] as const
export type PrivilegeKey = (typeof PRIVILEGES)[number]['key']

/** New members get these unless the inviter changes them (PRD round 3). */
export const DEFAULT_PERMISSIONS: Permissions = { add_expense: true, add_topup: true, export: true }
