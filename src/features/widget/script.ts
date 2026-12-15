// Fills the Scriptable widget template with this deployment's addresses and a widget key.
import template from './scriptable/pocked-widget.js?raw'

export function widgetScript(key: string, env: { url?: string; anonKey?: string; app?: string } = {}): string {
  const url = (env.url ?? (import.meta.env.VITE_SUPABASE_URL as string)).replace(/\/$/, '')
  const anon = env.anonKey ?? (import.meta.env.VITE_SUPABASE_ANON_KEY as string)
  const app = env.app ?? new URL(import.meta.env.BASE_URL, location.origin).href
  const values: Record<string, string> = { __API__: `${url}/rest/v1/rpc/widget_summary`, __ANON__: anon, __KEY__: key, __APP__: app }
  return template.replace(/__(API|ANON|KEY|APP)__/g, (m) => JSON.stringify(values[m]).slice(1, -1))
}
