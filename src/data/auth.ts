// Supabase auth: Google, with a 6-digit email code as the fallback (FR-1.1, FR-1.2).
import { useEffect, useState } from 'react'
import { requireSupabase, supabase, supabaseConfigured } from './supabase'
import { resetLocalData } from './db'
import { syncNow } from './sync'

/** Show Google only after the Google provider is set up in Supabase (repository variable VITE_GOOGLE_AUTH=true). */
export const googleEnabled: boolean = import.meta.env.VITE_GOOGLE_AUTH === 'true'
export { supabaseConfigured }

const redirectTo = () => window.location.origin + import.meta.env.BASE_URL

export async function sendEmailCode(email: string): Promise<void> {
  const { error } = await requireSupabase().auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: redirectTo() } })
  if (error) throw error
}

export async function verifyEmailCode(email: string, code: string): Promise<void> {
  const { error } = await requireSupabase().auth.verifyOtp({ email, token: code, type: 'email' })
  if (error) throw error
}

export async function signInWithGoogle(): Promise<void> {
  const { error } = await requireSupabase().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectTo() } })
  if (error) throw error
}

/** Sign out, then clear every local row (FR-1.9). */
export async function signOut(): Promise<void> {
  const { error } = await requireSupabase().auth.signOut()
  if (error) throw error
  await resetLocalData()
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; email: string | null; userId: string }

type SessionLike = { user: { id: string; email?: string | null } } | null

// Pending invites turn into memberships once per sign-in (accept_invites RPC).
let acceptedFor: string | null = null
function afterSignIn(userId: string) {
  if (acceptedFor === userId || !supabase) return
  acceptedFor = userId
  // New memberships show up with the next pull
  void supabase.rpc('accept_invites').then(({ error }) => { if (error) acceptedFor = null; else void syncNow() })
}

/** Sign-in state for the gate. The session lives in localStorage, so this resolves offline too. */
export function useAuthState(): AuthState {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  useEffect(() => {
    if (!supabase) return
    let alive = true
    const apply = (s: SessionLike) => {
      if (!alive) return
      if (s) afterSignIn(s.user.id)
      setState(s ? { status: 'signedIn', email: s.user.email ?? null, userId: s.user.id } : { status: 'signedOut' })
    }
    void supabase.auth.getSession().then(({ data }) => apply(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => apply(s))
    return () => { alive = false; data.subscription.unsubscribe() }
  }, [])
  return state
}

/** Maps Supabase auth errors to a sentence a person can act on. */
export function friendlyAuthError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (/not allowed|signups? not allowed|database error|allowlist/i.test(msg)) return 'Pockéd is private. That account is not on the list yet: ask the owner to invite you.'
  if (/expired|invalid/i.test(msg)) return 'That code is wrong or expired. Try again or ask for a new one.'
  if (/rate|too many/i.test(msg)) return 'Too many tries. Wait a minute and try again.'
  if (/fetch|network/i.test(msg)) return 'No connection. Check your internet and try again.'
  return msg
}
