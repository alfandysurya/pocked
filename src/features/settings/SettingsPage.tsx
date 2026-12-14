import { useState } from 'react'
import { signOut, supabaseConfigured, useAuthState } from '../../data/auth'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {supabaseConfigured ? <Account /> : (
        <Card>
          <p className="font-medium">Not connected</p>
          <p className="mt-1 text-sm text-muted">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to turn on sign-in.</p>
        </Card>
      )}
      <p className="text-center text-xs text-muted">Build {__BUILD_ID__}</p>
    </div>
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
