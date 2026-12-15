import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { signOut, supabaseConfigured, useAuthState } from '../../data/auth'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, Segmented, Select, TextInput, useAction } from '../../ui/forms'
import { setThemeChoice, themePref, type ThemeChoice } from '../../app/theme'
import { useLedger } from '../../data/hooks'
import { push, stamp } from '../../data/sync'
import type { Profile } from '../../data/types'

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Appearance />
      {supabaseConfigured ? <><ProfileCard /><Lists /><Account /></> : (
        <Card>
          <p className="font-medium">Not connected</p>
          <p className="mt-1 text-sm text-muted">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to turn on sign-in.</p>
        </Card>
      )}
      <p className="text-center text-xs text-muted">Build {__BUILD_ID__}</p>
    </div>
  )
}

/** Light, dark, or follow the phone. Saved on this device. */
function Appearance() {
  const choice = themePref.use()
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-semibold">Appearance</h2>
        <p className="text-sm text-muted">Saved on this device.</p>
      </div>
      <Segmented<ThemeChoice> label="Theme" value={choice} onChange={setThemeChoice}
        options={[{ value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
    </Card>
  )
}

function Account() {
  const auth = useAuthState()
  const [busy, setBusy] = useState(false)
  return (
    <Card className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-muted">Signed in as</p>
        <p className="font-medium">{auth.status === 'signedIn' ? auth.email : '…'}</p>
      </div>
      <PillButton variant="secondary" disabled={busy} onClick={() => { setBusy(true); void signOut().finally(() => setBusy(false)) }}>
        {busy ? 'Signing out…' : 'Sign out'}
      </PillButton>
    </Card>
  )
}

function ProfileCard() {
  const l = useLedger()
  const p = l?.me ? l.profiles.get(l.me) : undefined
  return p ? <ProfileForm key={p.user_id} p={p} /> : null
}

function ProfileForm({ p }: { p: Profile }) {
  const [name, setName] = useState(p.display_name ?? '')
  const [payday, setPayday] = useState(p.default_payday_day ?? 25)
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    void run(async () => {
      await push([{ table: 'profiles', row: { ...p, display_name: name.trim() || null, default_payday_day: payday, updated_at: stamp() } }])
      setSaved(true)
    })
  }
  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="font-semibold">Profile</h2>
        <Field label="Your name" hint="Shown to people you share budgets with.">
          {(id) => <TextInput id={id} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Usual payday" hint="New budgets start with this day of the month.">
          {(id) => (
            <Select id={id} value={payday} onChange={(e) => setPayday(Number(e.target.value))}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          )}
        </Field>
        <ErrorText>{error}</ErrorText>
        {saved ? <p role="status" className="text-sm text-lime-strong">Saved.</p> : null}
        <PillButton type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</PillButton>
      </form>
    </Card>
  )
}

function Lists() {
  const links = [['budget', 'Budget categories'], ['expense', 'Expense categories'], ['topup', 'Top-up categories']]
  return (
    <Card>
      <h2 className="font-semibold">Category lists</h2>
      <ul className="mt-2 divide-y divide-border">
        {links.map(([t, label]) => (
          <li key={t}><Link to={`/settings/categories/${t}`} className="flex min-h-12 items-center justify-between font-medium">{label}<span aria-hidden>›</span></Link></li>
        ))}
        <li><Link to="/budgets/archived" className="flex min-h-12 items-center justify-between font-medium">Archived budgets<span aria-hidden>›</span></Link></li>
      </ul>
    </Card>
  )
}
