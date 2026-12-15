import { describe, expect, it } from 'vitest'
import { widgetScript } from './script'

describe('widgetScript', () => {
  const key = 'pkw_' + 'a'.repeat(43)
  const s = widgetScript(key, { url: 'https://abc.supabase.co/', anonKey: 'anon.jwt', app: 'https://example.github.io/pocked/' })

  it('fills every placeholder', () => {
    expect(s).not.toMatch(/__(API|ANON|KEY|APP)__/)
    expect(s).toContain('const API = "https://abc.supabase.co/rest/v1/rpc/widget_summary"')
    expect(s).toContain(`const KEY = "${key}"`)
    expect(s).toContain('const ANON = "anon.jwt"')
    expect(s).toContain('const APP = "https://example.github.io/pocked/"')
  })

  it('is valid JavaScript (top-level await, as Scriptable runs it)', () => {
    expect(() => new Function(`return async () => {\n${s}\n}`)).not.toThrow()
  })
})
