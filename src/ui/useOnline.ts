// Whether the browser has a connection. Server-only actions (invites, members, archive) use it
// to disable their buttons with a short reason while offline.
import { useSyncExternalStore } from 'react'

function subscribe(cb: () => void) {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb) }
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
}

/** Shown next to a button that needs the server. */
export const OFFLINE_REASON = 'Needs a connection. You are offline.'
