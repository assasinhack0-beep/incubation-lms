import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import { HumanError } from './errors'

/* ------------------------------------------------------------------ install */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Call once at startup: the browser fires this early, before React renders. */
export function initPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    emit()
  })
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      // updateViaCache 'none': the browser always asks the server for a new sw.js (never its HTTP cache).
      navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
        // Pick up a new deploy promptly: when the app comes back to the front, and every 30 minutes.
        let checked = Date.now()
        const check = () => { if (Date.now() - checked > 60_000 && navigator.onLine) { checked = Date.now(); reg.update().catch(() => {}) } }
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
        setInterval(() => { checked = 0; check() }, 30 * 60_000)
      }).catch(() => {})
    })
  }
}

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

export function useCanInstall() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb) },
    () => !!deferred,
  )
}

export async function promptInstall() {
  if (!deferred) return false
  await deferred.prompt()
  const { outcome } = await deferred.userChoice
  deferred = null
  emit()
  return outcome === 'accepted'
}

/* ------------------------------------------------------------------ push */

export type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export function b64uToBytes(s: string) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
export function bytesToB64u(buf: ArrayBuffer | null) {
  if (!buf) return ''
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration()
  if (existing) return existing
  return navigator.serviceWorker.register('/sw.js')
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted') return 'off'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub ? 'on' : 'off'
}

async function save(sub: PushSubscription) {
  const json = sub.toJSON()
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_user_agent: navigator.userAgent,
  })
  if (error) throw error
}

/** Ask permission (must run from a tap), subscribe this device and save it. */
export async function enablePush(vapidKey: string) {
  if (!pushSupported()) throw new HumanError(isIOS() ? 'On iPhone, first add the app to your Home Screen, then open it from there.' : 'This browser does not support notifications.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new HumanError(perm === 'denied' ? 'Notifications are blocked. Allow them in your browser settings for this site.' : 'Notifications were not allowed.')
  const reg = await registration()
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (sub && bytesToB64u(sub.options.applicationServerKey) !== vapidKey) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(vapidKey) })
  await save(sub)
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
  await sub.unsubscribe()
}

/**
 * On app start: if this device already allowed notifications, make sure the
 * subscription exists, uses the current key, and is saved for this user.
 * Re-saves at most once a week.
 */
export async function syncPush(userId: string, vapidKey: string | null) {
  if (!vapidKey || !pushSupported() || Notification.permission !== 'granted') return
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) return
  let sub = await reg.pushManager.getSubscription()
  let changed = false
  if (sub && bytesToB64u(sub.options.applicationServerKey) !== vapidKey) {
    await sub.unsubscribe()
    sub = null
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(vapidKey) })
    changed = true
  }
  const key = `push-saved:${userId}`
  const last = JSON.parse(localStorage.getItem(key) ?? 'null') as { e: string; t: number } | null
  if (changed || !last || last.e !== sub.endpoint || Date.now() - last.t > 7 * 86400000) {
    await save(sub)
    localStorage.setItem(key, JSON.stringify({ e: sub.endpoint, t: Date.now() }))
  }
}

/** On sign-out: stop this device getting the previous person's notifications. */
export async function forgetDevice(userId: string | undefined) {
  if (userId) localStorage.removeItem(`push-saved:${userId}`)
  if (!pushSupported()) return
  try {
    await Promise.race([disablePush(), new Promise((r) => setTimeout(r, 2500))])
  } catch {
    /* never block sign-out */
  }
}

/* ------------------------------------------------------------------ banners */

export function dismissedRecently(key: string, days = 7) {
  const t = Number(localStorage.getItem(`dismiss:${key}`) ?? 0)
  return Date.now() - t < days * 86400000
}
export function dismiss(key: string) {
  localStorage.setItem(`dismiss:${key}`, String(Date.now()))
}
