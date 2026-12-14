import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { friendlyAuthError, googleEnabled, sendEmailCode, signInWithGoogle, supabaseConfigured, useAuthState, verifyEmailCode } from '../../data/auth'
import { PillButton } from '../../ui/PillButton'
import { Logo } from '../../ui/Logo'
import { useSession } from '../../data/session'
import { startSync } from '../../data/sync'
import { db, resetLocalData } from '../../data/db'
import { requireSupabase } from '../../data/supabase'

/** With Supabase configured nothing opens until you sign in. Without it (local dev) the shell is open. */
export function AuthGate({ children }: { children: ReactNode }) {
  if (!supabaseConfigured) return <>{children}</>
  return <Gate>{children}</Gate>
}

function Gate({ children }: { children: ReactNode }) {
  const auth = useAuthState()
  if (auth.status === 'signedIn') return <Synced key={auth.userId} userId={auth.userId} email={auth.email}>{children}</Synced>
  if (auth.status === 'loading') return <div className="grid h-full place-items-center text-muted">Loading…</div>
  return <LoginScreen />
}

const LAST_USER = 'pocked:user'
const LAST_EMAIL = 'pocked:userEmail'

/** Publishes who is signed in and runs the sync loop. A different account on this device starts
 *  from an empty local store, so nobody sees the previous account's rows; if that account still
 *  has unsynced changes, the person is warned first (TSD "Session expiry offline"). */
function Synced({ userId, email, children }: { userId: string; email: string | null; children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [switching, setSwitching] = useState<{ count: number; email: string | null } | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  useEffect(() => {
    let stop: (() => void) | null = null
    let alive = true
    void (async () => {
      const last = localStorage.getItem(LAST_USER)
      if (last !== userId) {
        const count = last ? await db.outbox.count() : 0
        if (count > 0 && !confirmed) {
          if (alive) setSwitching({ count, email: localStorage.getItem(LAST_EMAIL) })
          return
        }
        await resetLocalData()
        localStorage.setItem(LAST_USER, userId)
      }
      if (!alive) return
      localStorage.setItem(LAST_EMAIL, email ?? '')
      setSwitching(null)
      useSession.setState({ userId, email })
      setReady(true)
      stop = startSync()
    })()
    return () => { alive = false; stop?.(); useSession.setState({ userId: null, email: null }) }
  }, [userId, email, confirmed])
  if (switching) return <SwitchWarning count={switching.count} previous={switching.email} current={email} onContinue={() => setConfirmed(true)} />
  if (!ready) return <div className="grid h-full place-items-center text-muted">Loading…</div>
  return <>{children}</>
}

/** Another account signed in while the previous one still has changes waiting to sync. */
function SwitchWarning({ count, previous, current, onContinue }: { count: number; previous: string | null; current: string | null; onContinue: () => void }) {
  const [busy, setBusy] = useState(false)
  const changes = `${count} unsynced change${count === 1 ? '' : 's'}`
  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-4 p-6">
      <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5">
        <h1 className="text-xl font-semibold">Discard {changes}?</h1>
        <p className="text-sm">
          This device still has {changes} from {previous ? <b>{previous}</b> : 'the previous account'} that never reached the server.
          Continuing as {current ? <b>{current}</b> : 'this account'} discards them.
        </p>
        <p className="text-sm text-muted">To keep them, sign out and sign in again as {previous ?? 'that account'} while online.</p>
        <PillButton block className="bg-danger-strong hover:bg-danger" disabled={busy} onClick={() => { setBusy(true); onContinue() }}>
          Discard and continue
        </PillButton>
        <PillButton block variant="secondary" disabled={busy}
          onClick={() => { setBusy(true); void requireSupabase().auth.signOut({ scope: 'local' }).finally(() => setBusy(false)) }}>
          Sign out instead
        </PillButton>
      </div>
    </main>
  )
}

const input = 'min-h-12 w-full rounded-input border border-border bg-surface px-4 text-base focus:border-text focus:outline-none'

export function LoginScreen() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'start' | 'code'>('start')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try { await fn() } catch (e) { setError(friendlyAuthError(e)) } finally { setBusy(false) }
  }
  const submitEmail = (e: FormEvent) => { e.preventDefault(); void run(async () => { await sendEmailCode(email.trim()); setStep('code') }) }
  const submitCode = (e: FormEvent) => { e.preventDefault(); void run(() => verifyEmailCode(email.trim(), code.trim())) }

  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <Logo size={56} />
        <h1 className="text-3xl font-semibold">Pockéd</h1>
        <p className="text-muted">Payday budgets for you and your household.</p>
      </div>

      {step === 'start' ? (
        <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
          {googleEnabled ? (
            <>
              <PillButton type="button" block disabled={busy} onClick={() => void run(signInWithGoogle)}>
                <GoogleIcon /> Continue with Google
              </PillButton>
              <div className="flex items-center gap-3 text-sm text-muted"><span className="h-px flex-1 bg-border" />or get a code by email<span className="h-px flex-1 bg-border" /></div>
            </>
          ) : null}
          <form onSubmit={submitEmail} className="flex flex-col gap-3">
            <label className="text-sm font-medium" htmlFor="login-email">Email</label>
            <input id="login-email" type="email" required autoComplete="email" inputMode="email" value={email}
              onChange={(e) => setEmail(e.target.value)} className={input} />
            <PillButton type="submit" variant={googleEnabled ? 'secondary' : 'primary'} block disabled={busy || !email.includes('@')}>
              {busy ? 'Sending…' : 'Email me a sign-in code'}
            </PillButton>
          </form>
        </div>
      ) : (
        <form onSubmit={submitCode} className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5">
          <p className="text-sm">We emailed <b>{email}</b>. Tap the sign-in link in it, or type the 6-digit code if the email has one.</p>
          <label className="text-sm font-medium" htmlFor="login-code">Code</label>
          <input id="login-code" required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className={`${input} amount text-center text-2xl tracking-[0.4em]`} />
          <PillButton type="submit" block disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Sign in'}</PillButton>
          <PillButton type="button" variant="ghost" onClick={() => { setStep('start'); setCode('') }}>Use another email</PillButton>
        </form>
      )}
      {error ? <p role="alert" className="rounded-input border border-danger/30 bg-danger/10 p-3 text-center text-sm font-medium text-danger-strong">{error}</p> : null}
    </main>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
