import { useEffect } from 'react'
import { useIsFetching } from '@tanstack/react-query'

/* "Instant last screen" for students. Once a page has loaded, its rendered HTML is kept on this
   device; on the next cold start an inline script in index.html paints it before the JavaScript
   arrives, and React replaces it with live data a moment later. Only the student's own pages
   (no other people's data), never dialogs/toasts, cleared on sign-out (clearSnapshots). */
export const SNAP_KEY = 'snap:v1'
const MAX = 3
const MAX_BYTES = 250_000
const PATHS = /^\/app(\/level\/[\w-]+)?\/?$/

interface Snap { p: string; u: string; c: string; t: number; h: string }

function read(): Snap[] {
  try { return JSON.parse(localStorage.getItem(SNAP_KEY) ?? '[]') as Snap[] } catch { return [] }
}

function save(path: string, uid: string) {
  const root = document.getElementById('root')
  if (!root) return
  const copy = root.cloneNode(true) as HTMLElement
  copy.querySelectorAll('[data-sonner-toaster],[role=dialog],[role=region][aria-label=Suggestion],[data-no-snapshot],script').forEach((e) => e.remove())
  copy.querySelectorAll('img').forEach((i) => { if (!i.getAttribute('src')?.startsWith('/')) i.remove() }) // blob: photos die with the tab
  copy.querySelectorAll('.page-in').forEach((e) => e.classList.remove('page-in'))
  const h = copy.innerHTML
  if (h.length > MAX_BYTES) return
  const c = document.querySelector('link[rel=stylesheet]')?.getAttribute('href') ?? ''
  const list = [{ p: path, u: uid, c, t: Date.now(), h }, ...read().filter((s) => s.p !== path && s.u === uid)].slice(0, MAX)
  try { localStorage.setItem(SNAP_KEY, JSON.stringify(list)) } catch { clearSnapshots() }
}

export function clearSnapshots() {
  try { localStorage.removeItem(SNAP_KEY) } catch { /* blocked */ }
}

/** Save the page once nothing is loading any more (students only). */
export function useSnapshot(path: string, uid: string | undefined, student: boolean) {
  const busy = useIsFetching()
  useEffect(() => {
    if (!student || !uid || busy || !PATHS.test(path)) return
    const t = setTimeout(() => save(path, uid), 1500)
    return () => clearTimeout(t)
  }, [busy, path, uid, student])
}
