// Settings › Claude: the address to add Pockéd as a custom connector in Claude (supabase/functions/mcp).
import { useState } from 'react'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'

export const connectorUrl = () => `${(import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, '')}/functions/v1/mcp`

export function ClaudeCard() {
  const [copied, setCopied] = useState(false)
  const url = connectorUrl()
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-semibold">Claude</h2>
        <p className="text-sm text-muted">Ask Claude what's left or tell it what you spent. In Claude, open Settings › Connectors › Add custom connector and paste this address.</p>
      </div>
      <code className="block truncate rounded-input border border-border bg-canvas px-3 py-2 text-xs">{url}</code>
      <PillButton variant="secondary" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy address'}</PillButton>
    </Card>
  )
}
