import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, PageHeader, TextInput, Toggle, useAction } from '../../ui/forms'
import { can, isOwner, membersOf, nameOf, useLedger, type Ledger } from '../../data/hooks'
import { DEFAULT_PERMISSIONS, PRIVILEGES, type Budget, type BudgetMember, type Permissions, type PrivilegeKey } from '../../data/types'
import { inviteMember, removeMember, revokeInvite, setMemberPermissions } from './actions'
import { OFFLINE_REASON, useOnline } from '../../ui/useOnline'

export default function MembersPage() {
  const { id = '' } = useParams()
  const l = useLedger()
  if (!l) return <p className="text-muted">Loading…</p>
  const b = l.byId.get(id)
  if (!b) return <><PageHeader title="Members" /><p className="mt-4 text-muted">This budget is not available.</p></>
  const owner = isOwner(l, b.id)
  const mayInvite = !b.archived_at && (owner || can(l, b.id, 'invite'))
  const pending = l.invites.filter((i) => i.budget_id === b.id && i.status === 'pending')
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={`${b.name} · members`} />
      <Card>
        <ul className="divide-y divide-border">
          {membersOf(l, b.id).map((m) => <MemberRow key={m.user_id} l={l} b={b} m={m} />)}
        </ul>
      </Card>
      {mayInvite ? <InviteForm l={l} b={b} /> : null}
      {pending.length ? (
        <Card>
          <h2 className="font-semibold">Waiting to join</h2>
          <ul className="mt-2 divide-y divide-border">
            {pending.map((i) => <PendingInvite key={i.id} id={i.id} email={i.email} canRevoke={owner || i.invited_by === l.me} />)}
          </ul>
        </Card>
      ) : null}
      {!owner && l.myMembership.has(b.id) ? <LeaveButton budgetId={b.id} me={l.me ?? ''} /> : null}
    </div>
  )
}

function summary(p: Permissions, role: BudgetMember['role']) {
  if (role === 'owner') return 'Owner · every privilege'
  const on = PRIVILEGES.filter((x) => p[x.key]).map((x) => x.label)
  return on.length ? on.join(', ') : 'View only'
}

function MemberRow({ l, b, m }: { l: Ledger; b: Budget; m: BudgetMember }) {
  const [open, setOpen] = useState(false)
  const [perms, setPerms] = useState<Permissions>(m.permissions)
  const { busy, error, run } = useAction()
  const online = useOnline()
  const editable = isOwner(l, b.id) && m.role === 'member' && !b.archived_at
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{nameOf(l, m.user_id)}</p>
          <p className="text-xs text-muted">{summary(m.permissions, m.role)}</p>
        </div>
        {editable ? <PillButton variant="ghost" className="min-h-10 px-3 text-sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Close' : 'Privileges'}</PillButton> : null}
      </div>
      {open ? (
        <div className="mt-2 flex flex-col gap-2">
          <PermissionEditor value={perms} onChange={setPerms} />
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap gap-2">
            <PillButton disabled={busy || !online} onClick={() => void run(async () => { await setMemberPermissions(b.id, m.user_id, perms); setOpen(false) })}>Save privileges</PillButton>
            <PillButton variant="secondary" disabled={busy || !online} className="text-danger-strong"
              onClick={() => void run(async () => { await removeMember(b.id, m.user_id) })}>Remove from budget</PillButton>
          </div>
          <p className="text-xs text-muted">{online ? 'A removed member\'s past records stay in this budget.' : OFFLINE_REASON}</p>
        </div>
      ) : null}
    </li>
  )
}

/** Toggles per privilege, with a "View only" preset. */
export function PermissionEditor({ value, onChange, allowed }: { value: Permissions; onChange: (p: Permissions) => void; allowed?: (key: string) => boolean }) {
  const all = Object.fromEntries(PRIVILEGES.map((p) => [p.key, false])) as Permissions
  return (
    <div className="flex flex-col">
      <div className="flex gap-2 pb-1">
        <button type="button" className="text-xs font-medium underline" onClick={() => onChange({ ...all })}>View only</button>
        <button type="button" className="text-xs font-medium underline" onClick={() => onChange({ ...all, ...DEFAULT_PERMISSIONS })}>Defaults</button>
      </div>
      {PRIVILEGES.map((p) => (
        <Toggle key={p.key} label={p.label} hint={p.hint} checked={Boolean(value[p.key])}
          disabled={allowed ? !allowed(p.key) : false}
          onChange={(v) => onChange({ ...value, [p.key]: v })} />
      ))}
    </div>
  )
}

function InviteForm({ l, b }: { l: Ledger; b: Budget }) {
  const [email, setEmail] = useState('')
  const [perms, setPerms] = useState<Permissions>({ ...DEFAULT_PERMISSIONS })
  const [sent, setSent] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const online = useOnline()
  const owner = isOwner(l, b.id)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const to = email.trim()
    // An inviter who is not the owner cannot hand out privileges they lack
    const granted = owner ? perms : Object.fromEntries(Object.entries(perms).filter(([k, v]) => v && can(l, b.id, k as PrivilegeKey))) as Permissions
    void run(async () => { await inviteMember(b.id, to, granted); setSent(to); setEmail('') })
  }
  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h2 className="font-semibold">Invite someone</h2>
        <Field label="Their email" hint="They sign in to Pockéd with this address (Google or an email link) and join automatically.">
          {(id) => <TextInput id={id} type="email" inputMode="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <PermissionEditor value={perms} onChange={setPerms} allowed={owner ? undefined : (k) => can(l, b.id, k as PrivilegeKey)} />
        <ErrorText>{error}</ErrorText>
        {sent ? <p role="status" className="text-sm text-lime-strong">Invite saved. Tell {sent} to open Pockéd and sign in with that address.</p> : null}
        {!online ? <p className="text-sm text-muted">{OFFLINE_REASON}</p> : null}
        <PillButton type="submit" disabled={busy || !online || !email.includes('@')}>{busy ? 'Inviting…' : 'Invite'}</PillButton>
      </form>
    </Card>
  )
}

function PendingInvite({ id, email, canRevoke }: { id: string; email: string; canRevoke: boolean }) {
  const { busy, error, run } = useAction()
  const online = useOnline()
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0 truncate text-sm">{email}</span>
      {canRevoke ? <PillButton variant="ghost" className="min-h-10 px-3 text-sm" disabled={busy || !online} title={online ? undefined : OFFLINE_REASON} onClick={() => void run(async () => { await revokeInvite(id) })}>Cancel invite</PillButton> : null}
      <ErrorText>{error}</ErrorText>
    </li>
  )
}

function LeaveButton({ budgetId, me }: { budgetId: string; me: string }) {
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  const { busy, error, run } = useAction()
  const online = useOnline()
  return (
    <div className="flex flex-col gap-2">
      <ErrorText>{error}</ErrorText>
      {!online ? <p className="text-center text-xs text-muted">{OFFLINE_REASON}</p> : null}
      <PillButton variant="secondary" className="text-danger-strong" disabled={busy || !online}
        onClick={() => confirm ? void run(async () => { await removeMember(budgetId, me); navigate('/', { replace: true }) }) : setConfirm(true)}>
        {confirm ? 'Tap again to leave this budget' : 'Leave budget'}
      </PillButton>
    </div>
  )
}
