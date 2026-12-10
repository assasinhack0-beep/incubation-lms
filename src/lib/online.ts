import { onlineManager } from '@tanstack/react-query'

/* Item 15: know when the connection is really gone. The browser's navigator.onLine misses "connected
   to Wi-Fi but no internet", so a request that fails at the network level also counts as offline. Then
   a tiny health check runs (5 s, 10 s, 20 s, at most every 30 s) until the server answers again. Reads
   and queued writes pause while offline and resume on their own (TanStack Query's onlineManager). */

let probe: (() => Promise<boolean>) | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let delay = 5000

export function setHealthProbe(p: () => Promise<boolean>) { probe = p }

function check() {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    if (navigator.onLine === false) return // the browser's own 'online' event will bring us back
    const ok = await (probe?.() ?? Promise.resolve(true)).catch(() => false)
    if (ok) { delay = 5000; onlineManager.setOnline(true) } else { delay = Math.min(delay * 2, 30_000); check() }
  }, delay)
}

/** A request failed before reaching the server (no response at all). */
export function networkFailed() {
  if (!onlineManager.isOnline()) return
  onlineManager.setOnline(false)
  delay = 5000
  check()
}

if (typeof window !== 'undefined') window.addEventListener('online', () => { clearTimeout(timer); onlineManager.setOnline(true) })
