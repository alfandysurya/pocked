// Transfer pairs (FR-2.11): one transfer_out in the source and one transfer_in in the target,
// with the same transfer_id, amount and date. Pure, so the rules are tested without a server.
import type { Transaction } from '../../data/types'
import type { Ymd } from '../../domain/period'

export type TransferDraft = { fromId: string; toId: string; amount: number; date: Ymd; note: string }
export type PairIds = { out: string; in: string; transfer: string }

/** Why a draft cannot be saved, or null when it can. */
export function transferProblem(d: Partial<TransferDraft>): string | null {
  if (!d.amount || !Number.isSafeInteger(d.amount) || d.amount <= 0) return 'Enter an amount above zero.'
  if (!d.fromId) return 'Pick the budget to move money from.'
  if (!d.toId) return 'Pick the budget that receives it.'
  if (d.fromId === d.toId) return 'Pick two different budgets.'
  if (!d.date) return 'Pick a date.'
  return null
}

export function buildTransferPair(d: TransferDraft, me: string, ids: PairIds, ts: number): [Transaction, Transaction] {
  const problem = transferProblem(d)
  if (problem) throw new Error(problem)
  const common = {
    category_id: null, amount: d.amount, date: d.date, note: d.note.trim() || null,
    transfer_id: ids.transfer, created_by: me, deleted_at: null, updated_at: ts,
  }
  return [
    { ...common, id: ids.out, budget_id: d.fromId, type: 'transfer_out' },
    { ...common, id: ids.in, budget_id: d.toId, type: 'transfer_in' },
  ]
}

/** The two halves of the transfer `t` belongs to, out first; null when the other half is not visible. */
export function pairOf(txs: Transaction[], t: Transaction): [Transaction, Transaction] | null {
  if (!t.transfer_id) return null
  const both = txs.filter((x) => x.transfer_id === t.transfer_id)
  const out = both.find((x) => x.type === 'transfer_out')
  const inn = both.find((x) => x.type === 'transfer_in')
  return out && inn ? [out, inn] : null
}

/** Both halves deleted together, with the same deleted_at (the server checks they match). */
export function deletedPair(pair: [Transaction, Transaction], when: string, ts: number): [Transaction, Transaction] {
  const [out, inn] = pair
  const stampFor = (t: Transaction) => Math.max(ts, t.updated_at + 1)
  return [
    { ...out, deleted_at: when, updated_at: stampFor(out) },
    { ...inn, deleted_at: when, updated_at: stampFor(inn) },
  ]
}
