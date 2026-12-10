import type { QueryClient } from '@tanstack/react-query'
import { qk } from './queries/keys'
import type { Profile } from './types'

/* Returning users: their own profile is kept on this device so the first screen can render
   (and its data requests start) without waiting for the profile request. It is always
   re-fetched in the background, so a change (e.g. account paused) shows up within a second. */
const KEY = 'profile-cache'

export function sessionUserId(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!
      if (/^sb-.+-auth-token$/.test(k)) return (JSON.parse(localStorage.getItem(k)!) as { user?: { id?: string } }).user?.id ?? null
    }
  } catch { /* storage blocked */ }
  return null
}

export function saveProfile(p: Profile | undefined) {
  try { if (p) localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* full or blocked */ }
}

export function clearProfile() {
  try { localStorage.removeItem(KEY) } catch { /* blocked */ }
}

/** Put the cached profile into the query cache as already-stale data. */
export function seedProfile(qc: QueryClient): Profile | null {
  try {
    const uid = sessionUserId()
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Profile | null
    if (!uid || p?.id !== uid) return null
    qc.setQueryData(qk.profile(uid), p, { updatedAt: 0 })
    return p
  } catch {
    return null
  }
}
