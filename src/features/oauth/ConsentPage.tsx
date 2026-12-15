// Sign-in consent for apps that connect to Pockéd through Supabase Auth's OAuth 2.1 server, such as Claude
// (the MCP connector in supabase/functions/mcp). Supabase sends the person here with ?authorization_id=…
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PENDING } from './pending'
import { requireSupabase } from '../../data/supabase'
import { Card } from '../../ui/Card'
import { Logo } from '../../ui/Logo'
import { PillButton } from '../../ui/PillButton'
import { ErrorText } from '../../ui/forms'

type Details = { client: { name: string; uri?: string }; redirect_uri: string; user: { email: string } }

export default function ConsentPage() {
  const [params] = useSearchParams()
  const id = params.get('authorization_id')
  const [details, setDetails] = useState<Details | null>(null)
  const [error, setError] = useState<string | null>(id ? null : 'This link is missing its request. Start connecting again from the app that sent you here.')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    let alive = true
    void requireSupabase().auth.oauth.getAuthorizationDetails(id).then(({ data, error }) => {
      if (!alive) return
      if (error || !data) { setError('This request has expired or was already answered. Start connecting again.'); localStorage.removeItem(PENDING); return }
      // Already allowed before: Supabase answers with where to go next
      if (!('authorization_id' in data) && 'redirect_url' in data) { localStorage.removeItem(PENDING); location.assign(data.redirect_url); return }
      setDetails(data as unknown as Details)
    })
    return () => { alive = false }
  }, [id])

  const decide = async (allow: boolean) => {
    if (!id) return
    setBusy(true)
    const auth = requireSupabase().auth.oauth
    const { data, error } = allow
      ? await auth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await auth.denyAuthorization(id, { skipBrowserRedirect: true })
    localStorage.removeItem(PENDING)
    if (error || !data) { setBusy(false); setError(error?.message ?? 'Something went wrong. Try again.'); return }
    location.assign(data.redirect_url)
  }

  const host = details ? new URL(details.redirect_uri).host : ''
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-4 p-4">
      <div className="flex items-center gap-3"><Logo size={40} /><span className="text-xl font-semibold">Pockéd</span></div>
      <Card className="flex flex-col gap-4">
        {details ? (<>
          <div>
            <h1 className="text-xl font-semibold">Connect {details.client.name || 'this app'}?</h1>
            <p className="mt-1 text-sm text-muted">Signed in as {details.user.email}</p>
          </div>
          <div className="text-sm">
            <p className="font-medium">It will be able to</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>see your budgets, goals and records</li>
              <li>add expenses and top-ups, and delete them</li>
            </ul>
            <p className="mt-2 text-xs text-muted">Only in budgets where you may do this yourself. You go back to {host}.</p>
          </div>
          <div className="flex gap-3">
            <PillButton variant="secondary" className="flex-1" disabled={busy} onClick={() => void decide(false)}>Deny</PillButton>
            <PillButton className="flex-1" disabled={busy} onClick={() => void decide(true)}>{busy ? 'One moment…' : 'Allow'}</PillButton>
          </div>
        </>) : error ? null : <p className="text-muted">Loading…</p>}
        <ErrorText>{error}</ErrorText>
        {error ? <BackHome /> : null}
      </Card>
    </div>
  )
}

function BackHome() {
  const navigate = useNavigate()
  return <PillButton variant="secondary" onClick={() => navigate('/', { replace: true })}>Go to Pockéd</PillButton>
}
