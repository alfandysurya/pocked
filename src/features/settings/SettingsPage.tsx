import { useRef, useState, type FormEvent } from 'react'
import { Avatar, pictureFromFile } from '../../ui/Avatar'
import { checkForUpdate } from '../../app/update'
import { Link } from 'react-router-dom'
import { signOut, supabaseConfigured, useAuthState } from '../../data/auth'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, Field, Segmented, TextInput, useAction } from '../../ui/forms'
import { setThemeChoice, themePref, type ThemeChoice } from '../../app/theme'
import { useLedger } from '../../data/hooks'
import { push, stamp } from '../../data/sync'
import type { Profile } from '../../data/types'
import { PaydayCard } from './PaydayCard'
import { WidgetCard } from '../widget/WidgetCard'
import { ClaudeCard } from './ClaudeCard'

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {supabaseConfigured ? <><ProfileCard /><Lists /><Account /><Advanced /></> : (<>
        <Appearance />
        <Card>
          <p className="font-medium">Not connected</p>
          <p className="mt-1 text-sm text-muted">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to turn on sign-in.</p>
        </Card>
      </>)}
      <BuildInfo />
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

/** The running build, with a button that fetches and loads a newer one straight away. */
function BuildInfo() {
  const [state, setState] = useState<'idle' | 'checking' | 'updating' | 'latest' | 'offline' | 'unavailable'>('idle')
  const label = { idle: 'Check for updates', checking: 'Checking…', updating: 'Updating…', latest: 'You have the latest version', offline: 'You are offline', unavailable: 'Reload to update' }[state]
  const check = () => {
    if (state === 'unavailable') return location.reload()
    setState('checking')
    void checkForUpdate().then(setState, () => setState('unavailable'))
  }
  return (
    <div className="flex flex-col items-center gap-1 pb-2 text-center">
      <p className="text-xs text-muted">Build {__BUILD_ID__}</p>
      <button type="button" onClick={check} disabled={state === 'checking' || state === 'updating'} aria-live="polite"
        className="min-h-10 rounded-full border border-border bg-surface px-4 text-sm font-semibold hover:bg-track disabled:text-muted">{label}</button>
    </div>
  )
}

/** Rarely needed settings, folded away: the Home Screen widget and the Claude connector. */
function Advanced() {
  const [open, setOpen] = useState(false)
  return (
    <section className="flex flex-col gap-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex min-h-12 items-center justify-between rounded-card border border-border bg-surface px-5 font-semibold">
        Advanced
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden
          className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open ? <><WidgetCard /><ClaudeCard /></> : null}
    </section>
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
  // Profile first, then Appearance, then the budget period
  return p && l ? <><ProfileForm key={p.user_id} p={p} /><Appearance /><PaydayCard l={l} p={p} /></> : <Appearance />
}

function ProfileForm({ p }: { p: Profile }) {
  const [name, setName] = useState(p.display_name ?? '')
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSaved(false)
    void run(async () => {
      await push([{ table: 'profiles', row: { ...p, display_name: name.trim() || null, updated_at: stamp() } }])
      setSaved(true)
    })
  }
  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="font-semibold">Profile</h2>
        <ProfilePhoto p={p} name={name} />
        <Field label="Your name" hint="Shown to people you share budgets with.">
          {(id) => <TextInput id={id} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <ErrorText>{error}</ErrorText>
        {saved ? <p role="status" className="text-sm text-lime-strong">Saved.</p> : null}
        <PillButton type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</PillButton>
      </form>
    </Card>
  )
}

/** Profile picture: pick a photo (cropped to a square and shrunk to a few KB), saved straight away. */
function ProfilePhoto({ p, name }: { p: Profile; name: string }) {
  const input = useRef<HTMLInputElement>(null)
  const { busy, error, run } = useAction()
  const save = (avatar_url: string | null) => push([{ table: 'profiles', row: { ...p, avatar_url, updated_at: stamp() } }])
  const preview = { ...p, display_name: name.trim() || p.display_name }
  return (
    <div className="flex items-center gap-4">
      <button type="button" onClick={() => input.current?.click()} aria-label="Change profile picture" className="pk-press relative rounded-full">
        <Avatar profile={preview} size={72} />
        <span aria-hidden className="absolute -right-0.5 -bottom-0.5 grid h-7 w-7 place-items-center rounded-full border-2 border-surface bg-text text-on-text">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        </span>
      </button>
      <div className="flex flex-col items-start gap-1">
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="min-h-10 rounded-full px-1 text-sm font-semibold hover:underline">
          {busy ? 'Saving…' : p.avatar_url ? 'Change photo' : 'Add a photo'}
        </button>
        {p.avatar_url ? <button type="button" disabled={busy} onClick={() => void run(() => save(null))} className="min-h-10 rounded-full px-1 text-sm text-muted hover:underline">Remove photo</button> : null}
        <p className="text-xs text-muted">Shown to people you share budgets with.</p>
        <ErrorText>{error}</ErrorText>
      </div>
      <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(async () => save(await pictureFromFile(f))) }} />
    </div>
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
