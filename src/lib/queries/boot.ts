import type { QueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import { monthStart, pkDay } from '../attendance'
import { qk } from './keys'

/**
 * Item 27: the first screen's data in ONE request (boot_data) instead of ~10. Karachi → Tokyo is a long round trip,
 * and the queries themselves take < 100 ms. Started in main.tsx next to the session check; each query's first fetch
 * takes its part from here (once), later refreshes go straight to the server. Missing parts (no permission, SQL not
 * run yet, request failed) resolve to undefined and the query makes its own request as before.
 */
type Parts = Record<string, unknown>
let boot: Promise<Parts | null> | null = null
let startedAt = 0
let bootUid = ''
const used = new Set<string>()

export function startBoot(uid: string) {
  if (boot) return
  startedAt = Date.now()
  bootUid = uid
  // The "last seen" ping rides along (same 10-minute throttle as AuthProvider, which then skips it).
  let touch = false
  try {
    const key = `seen:${uid}`
    touch = Date.now() - Number(localStorage.getItem(key) ?? 0) >= 10 * 60_000
    if (touch) localStorage.setItem(key, String(Date.now()))
  } catch { /* storage blocked */ }
  boot = supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    // Sign-in code still owed (staff with an authenticator): their data is hidden until then, so don't keep it.
    .then(({ data }) => (data?.currentLevel === 'aal1' && data.nextLevel === 'aal2' ? null
      : supabase.rpc('boot_data', { p_month: monthStart(pkDay()), p_touch: touch })
        .then(({ data: d, error }) => (error || !d || typeof d !== 'object' ? null : remember(uid, d as Parts)))))
    .catch(() => null)
}

/** The part for a query's first fetch, or undefined (then fetch it yourself). Only within 30 s of start. */
export async function fromBoot<T>(part: string, forUid?: string): Promise<T | undefined> {
  if (!boot || used.has(part) || Date.now() - startedAt > 30_000 || (forUid !== undefined && forUid !== bootUid)) return undefined
  used.add(part)
  const all = await boot
  return all && part in all ? (all[part] as T) : undefined
}

/** Signed out: nothing from this session may be reused. */
export function resetBoot() {
  boot = null
  bootUid = ''
  used.clear()
  try { localStorage.removeItem(SAVED) } catch { /* blocked */ }
}

/* Instant data on the next visit: the last boot result is kept on this device (one person, cleared on sign-out)
   and put into the cache as already-stale data, so pages paint at once and refresh in the background. */
const SAVED = 'boot-cache:v1'
const MAX_BYTES = 400_000

function remember(uid: string, parts: Parts): Parts {
  try {
    const json = JSON.stringify({ u: uid, m: monthStart(pkDay()), p: parts })
    if (json.length <= MAX_BYTES) localStorage.setItem(SAVED, json)
    else localStorage.removeItem(SAVED)
  } catch { /* full or blocked */ }
  return parts
}

const keysFor = (uid: string, month: string): Record<string, readonly unknown[]> => ({
  config: qk.config, announcements: ['announcements', 'inbox'], late: ['late-comers', month], early: ['early-leavers', month],
  progress: qk.progress(uid), outreach: qk.outreach(uid), overview: qk.overview, watch: ['watch'],
  signups: ['signups-pending'], queue: qk.queue, leave: ['leave', 'staff'],
})

/** Put the saved first-screen data for this person into the cache (stale, so it is refetched right away). */
export function seedBoot(qc: QueryClient, uid: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? 'null') as { u: string; m: string; p: Parts } | null
    if (!saved || saved.u !== uid || saved.m !== monthStart(pkDay())) return
    const keys = keysFor(uid, saved.m)
    for (const [part, value] of Object.entries(saved.p)) {
      if (keys[part] && value !== undefined && qc.getQueryData(keys[part]) === undefined) qc.setQueryData(keys[part], value, { updatedAt: 0 })
    }
  } catch { /* bad JSON or blocked: just no instant data */ }
}
