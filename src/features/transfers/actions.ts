// Transfer writes. Both halves travel as ONE push_changes entry {table: 'transfer_pair'}, so the
// server applies them together. The M2 outbox will replace this body with writeTransfer(out, in).
import { db } from '../../data/db'
import { supabase } from '../../data/supabase'
import { friendlyError } from '../../data/errors'
import { syncNow } from '../../data/sync'
import type { Transaction } from '../../data/types'

type PushResult = { applied: number; rejected: { table: string; id: string | null; reason: string; server_row: Record<string, unknown> | null }[] }

export async function pushTransfer(out: Transaction, inn: Transaction): Promise<void> {
  if (!supabase) throw new Error('Sync is not configured.')
  if (!navigator.onLine) throw new Error('No connection. Pockéd needs the internet to save for now.')
  const { data, error } = await supabase.rpc('push_changes', { rows: [{ table: 'transfer_pair', rows: [out, inn] }] })
  if (error) throw new Error(friendlyError(error))
  const res = data as PushResult
  if (res.rejected.length) {
    void syncNow()
    throw new Error(friendlyError(res.rejected[0].reason))
  }
  await db.transactions.bulkPut([out, inn])
  void syncNow()
}
