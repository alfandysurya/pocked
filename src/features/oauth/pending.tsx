// A consent request kept across sign-in (see ConsentPage). Small, so the app can load it before the sign-in gate.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

export const PENDING = 'pocked:oauthPending'

/** When signed out, keeps the request across a sign-in by email link, which lands on Home. Call before the
 *  sign-in gate. Signed in, the consent page opens straight away and nothing needs keeping. */
export function rememberConsentRequest(loc: Location = location) {
  const id = new URLSearchParams(loc.search).get('authorization_id')
  const signedIn = Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k))
  if (loc.pathname.endsWith('/oauth/consent') && id && !signedIn) localStorage.setItem(PENDING, JSON.stringify({ id, at: Date.now() }))
}

/** After a sign-in elsewhere, goes back to a consent request made in the last 10 minutes. */
export function ResumeConsent() {
  const navigate = useNavigate()
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PENDING) ?? 'null') as { id: string; at: number } | null
      if (p && Date.now() - p.at < 10 * 60_000 && !location.pathname.endsWith('/oauth/consent')) {
        navigate(`/oauth/consent?authorization_id=${encodeURIComponent(p.id)}`, { replace: true })
      } else if (p && Date.now() - p.at >= 10 * 60_000) localStorage.removeItem(PENDING)
    } catch { localStorage.removeItem(PENDING) }
  }, [navigate])
  return null
}

