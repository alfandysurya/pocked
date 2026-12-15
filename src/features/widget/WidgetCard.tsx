// Settings › Home Screen widget: makes a read-only widget key and hands over a ready Scriptable script with it.
// The key is shown once (only its hash is stored); keys in use are listed and can be turned off.
import { useCallback, useEffect, useState } from 'react'
import { requireSupabase } from '../../data/supabase'
import { Card } from '../../ui/Card'
import { PillButton } from '../../ui/PillButton'
import { ErrorText, useAction } from '../../ui/forms'
import { OFFLINE_REASON, useOnline } from '../../ui/useOnline'
import { widgetScript } from './script'

type WidgetKey = { id: string; label: string; created_at: string; last_used_at: string | null }

const when = (iso: string | null) => (iso
  ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
  : null)

export function WidgetCard() {
  const online = useOnline()
  const [keys, setKeys] = useState<WidgetKey[] | null>(null)
  const [script, setScript] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const { busy, error, run } = useAction()

  const refresh = useCallback(async () => {
    const { data, error } = await requireSupabase().from('widget_keys')
      .select('id,label,created_at,last_used_at').is('revoked_at', null).order('created_at')
    if (error) throw new Error(error.message)
    setKeys(data as WidgetKey[])
  }, [])
  useEffect(() => { if (online) void refresh().catch(() => undefined) }, [online, refresh])

  const create = () => run(async () => {
    const { data, error } = await requireSupabase().rpc('create_widget_key', { label: 'iPhone widget' })
    if (error) throw new Error(error.message.includes('too_many_keys') ? 'You have 5 widget keys already. Turn one off first.' : error.message)
    setScript(widgetScript(data as string))
    setCopied(false)
    await refresh()
  })
  const revoke = (id: string) => run(async () => {
    const { error } = await requireSupabase().rpc('revoke_widget_key', { key_id: id })
    if (error) throw new Error(error.message)
    await refresh()
  })
  const copy = async () => {
    if (!script) return
    await navigator.clipboard.writeText(script)
    setCopied(true)
  }

  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="font-semibold">Home Screen widget</h2>
        <p className="text-sm text-muted">What's left in each budget, on your iPhone through the Scriptable app.</p>
      </div>

      {script ? (
        <div className="flex flex-col gap-3 rounded-input border border-border p-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Install <a className="font-semibold underline" href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noreferrer">Scriptable</a>.</li>
            <li>Copy the script, then in Scriptable tap + and paste it.</li>
            <li>Add a Scriptable widget to your Home Screen, hold it, Edit Widget, and pick the script.</li>
          </ol>
          <PillButton onClick={() => void copy()}>{copied ? 'Copied' : 'Copy script'}</PillButton>
          <p className="text-xs text-muted">Shown once. It holds a key that can read your budgets, so keep it to yourself.</p>
          <button type="button" onClick={() => setScript(null)} className="self-start text-sm font-semibold text-muted hover:underline">Done</button>
        </div>
      ) : (
        <PillButton variant="secondary" disabled={!online || busy} onClick={() => void create()}>
          {busy ? 'Making…' : keys?.length ? 'Set up another widget' : 'Set up widget'}
        </PillButton>
      )}
      {!online ? <p className="text-xs text-muted">{OFFLINE_REASON}</p> : null}

      {keys?.length ? (
        <ul className="divide-y divide-border">
          {keys.map((k) => (
            <li key={k.id} className="flex min-h-12 items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{k.label}</p>
                <p className="text-xs text-muted">{k.last_used_at ? `Last read ${when(k.last_used_at)}` : 'Not used yet'}</p>
              </div>
              <button type="button" disabled={!online || busy} onClick={() => void revoke(k.id)}
                className="min-h-10 shrink-0 rounded-full px-3 text-sm font-semibold text-danger-strong hover:bg-track disabled:text-muted">Turn off</button>
            </li>
          ))}
        </ul>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  )
}
