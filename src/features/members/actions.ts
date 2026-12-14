// Membership changes go only through server functions, so nobody can grant themselves access.
import { callRpc } from '../../data/sync'
import type { Permissions } from '../../data/types'

export const inviteMember = (budgetId: string, email: string, permissions: Permissions) =>
  callRpc<string>('invite_member', { budget_id: budgetId, email: email.trim().toLowerCase(), permissions, contribution: 0 })

export const revokeInvite = (inviteId: string) => callRpc('revoke_invite', { invite_id: inviteId })

export const setMemberPermissions = (budgetId: string, userId: string, permissions: Permissions) =>
  callRpc('set_member_permissions', { budget_id: budgetId, user_id: userId, permissions })

/** The owner removes a member, or a member leaves. Their records stay. */
export const removeMember = (budgetId: string, userId: string) =>
  callRpc('remove_member', { budget_id: budgetId, user_id: userId })

/** Joins every pending invite for the signed-in email (the server checks the email and the cap). */
export const acceptInvites = () => callRpc<string[]>('accept_invites', {})

/** Agreed amount per period for the plan view (FR-2.10): the owner for anyone, a member for themselves. */
export const setContribution = (budgetId: string, userId: string, amount: number) =>
  callRpc('set_contribution', { budget_id: budgetId, user_id: userId, amount })
