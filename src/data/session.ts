// Who is signed in and how the last sync went. Set by AuthGate and the sync loop.
import { create } from 'zustand'

type SessionState = {
  userId: string | null
  email: string | null
  syncing: boolean
  lastSyncedAt: number | null
  syncError: string | null
}

export const useSession = create<SessionState>(() => ({
  userId: null, email: null, syncing: false, lastSyncedAt: null, syncError: null,
}))

export const currentUserId = () => useSession.getState().userId

/** Today on the device's calendar, as 'YYYY-MM-DD'. */
export const today = () => new Date().toLocaleDateString('en-CA')
