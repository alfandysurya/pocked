import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, useAction } from '../../ui/forms'
import { useSession } from '../../data/session'
import type { Ledger } from '../../data/hooks'
import { acceptInvites } from './actions'

/** Pending invites for the signed-in email, as cards with "Join" (FR-1.4, FR-1.5). The budget
 *  itself is unreadable until joining, so its name shows only when the device already knows it. */
export function InviteCards({ l }: { l: Ledger }) {
  const sessionEmail = useSession((s) => s.email)
  const email = (sessionEmail ?? l.profiles.get(l.me ?? '')?.email ?? '').toLowerCase()
  const { busy, error, run } = useAction()
  const pending = l.invites.filter((i) => i.status === 'pending' && i.email.toLowerCase() === email && !l.myMembership.has(i.budget_id))
  if (!email || !pending.length) return null
  return (
    <div className="flex flex-col gap-2">
      {pending.map((i) => {
        const name = l.byId.get(i.budget_id)?.name
        const from = l.profiles.get(i.invited_by)
        const who = from?.display_name || from?.email
        return (
          <Card key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-lime bg-lime/15">
            <div className="min-w-0">
              <p className="font-semibold">{name ?? 'A shared budget'}</p>
              <p className="text-sm text-muted">{who ? `${who} invited you to share it.` : 'You were invited to share a budget.'} Join to see it and spend from it.</p>
            </div>
            <PillButton disabled={busy} onClick={() => void run(async () => { await acceptInvites() })}>{busy ? 'Joining…' : 'Join'}</PillButton>
          </Card>
        )
      })}
      <ErrorText>{error}</ErrorText>
    </div>
  )
}
