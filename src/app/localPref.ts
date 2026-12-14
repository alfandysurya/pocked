import { useSyncExternalStore } from 'react'

/** A small per-device preference in localStorage with a React hook (name, Home layout, …). */
export function localPref<T>(key: string, fallback: T, parse: (raw: string) => T = (r) => JSON.parse(r) as T, write: (v: T) => string = (v) => JSON.stringify(v)) {
  const listeners = new Set<() => void>()
  let cache: { raw: string | null; value: T } | null = null
  const get = (): T => {
    let raw: string | null = null
    try { raw = localStorage.getItem(key); } catch { /* private mode */ }
    if (cache && cache.raw === raw) return cache.value
    let value = fallback
    if (raw !== null) { try { value = parse(raw); } catch { value = fallback; } }
    cache = { raw, value }
    return value
  }
  const set = (v: T): void => {
    try { localStorage.setItem(key, write(v)); } catch { /* private mode */ }
    listeners.forEach((l) => l())
  }
  const use = (): T => useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, get, () => fallback)
  return { get, set, use }
}
