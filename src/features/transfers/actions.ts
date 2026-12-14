// Transfer writes. Both halves go into the outbox as ONE transfer_pair entry, so the server
// applies them together and they also work offline.
import { writeTransfer } from '../../data/sync'
import type { Transaction } from '../../data/types'

export async function pushTransfer(out: Transaction, inn: Transaction): Promise<void> {
  await writeTransfer(out, inn)
}
