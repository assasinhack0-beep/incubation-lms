import { useSyncExternalStore } from 'react'

/** True while the media query matches (e.g. '(min-width: 768px)'); updates on resize / rotation. */
export function useMedia(query: string, fallback = true) {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb) },
    () => window.matchMedia(query).matches,
    () => fallback,
  )
}
