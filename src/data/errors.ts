// Server error codes (raised as P0001 with the code as message) mapped to sentences.
const MESSAGES: [RegExp, string][] = [
  [/budget_cap/, 'You already have 10 active budgets. Archive one before adding another.'],
  [/category_mismatch/, 'That category does not belong to this budget’s owner. Pick another one.'],
  [/owner_only/, 'Only the budget’s owner can do that.'],
  [/not_allowed|row-level security/, 'You do not have permission to do that in this budget. It may also have been archived.'],
  [/not_member/, 'You are no longer a member of this budget.'],
  [/already_member/, 'That person is already a member of this budget.'],
  [/invalid_email/, 'That email address does not look right.'],
  [/invalid_permissions/, 'Those privileges are not valid.'],
  [/invalid_move/, 'Pick another active budget that you own.'],
  [/transfer_pair_invalid/, 'A move needs both halves with the same amount and date, in two different budgets.'],
  [/carry_locked/, 'That period-end entry can no longer change: a later period has closed.'],
  [/invalid_amount/, 'Enter an amount of zero or more.'],
  [/archived/, 'This budget is archived.'],
  [/stale/, 'Someone changed this in the meantime. Your screen now shows their version; try again.'],
  [/duplicate key.*categories_active_name|categories_active_name/, 'A category with that name already exists in this list.'],
  [/duplicate key/, 'That already exists.'],
  [/not_found/, 'That no longer exists.'],
  [/JWT|not authenticated/i, 'Your session expired. Sign in again.'],
  [/Failed to fetch|NetworkError|network/i, 'No connection. Pockéd needs the internet to save for now.'],
]

export function friendlyError(e: unknown): string {
  const msg = typeof e === 'string' ? e
    : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message)
      : String(e)
  for (const [re, text] of MESSAGES) if (re.test(msg)) return text
  return msg || 'Something went wrong.'
}
