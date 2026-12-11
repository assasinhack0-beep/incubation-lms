import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { useIsFetching } from '@tanstack/react-query'
import { PageLoader } from './ui'

/* Item 21: thin bar at the top while a page change is still loading after ~300 ms: its code (Suspense) or its
   first data. Fixed position (no layout shift); main gets aria-busy meanwhile. Background refreshes never show it. */
let suspended = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Suspense fallback for pages: the usual loader, and tells the bar a page is loading. */
export function RouteFallback() {
  useEffect(() => { suspended++; emit(); return () => { suspended--; emit() } }, [])
  return <PageLoader />
}

const DELAY = 300, GRACE = 150, MAX = 15_000

export function TopProgress() {
  const { pathname } = useLocation()
  const fetching = useIsFetching({ predicate: (q) => q.state.data === undefined }) // first loads only, not refreshes
  const susp = useSyncExternalStore(subscribe, () => suspended)
  const [since, setSince] = useState<number | null>(null)
  const [visible, setVisible] = useState(false)
  const busy = since !== null && (susp > 0 || fetching > 0)

  useEffect(() => { setSince(Date.now()) }, [pathname])
  useEffect(() => {
    if (since === null) return
    if (busy) {
      const t = setTimeout(() => setVisible(true), Math.max(0, DELAY - (Date.now() - since)))
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => { setSince(null); setVisible(false) }, GRACE) // queries of a new page start right after it renders
    return () => clearTimeout(t)
  }, [busy, since])
  useEffect(() => {
    if (since === null) return
    const t = setTimeout(() => { setSince(null); setVisible(false) }, MAX)
    return () => clearTimeout(t)
  }, [since])
  useEffect(() => {
    const main = document.querySelector('main')
    if (visible) main?.setAttribute('aria-busy', 'true'); else main?.removeAttribute('aria-busy')
  }, [visible])

  if (!visible) return null
  return (
    <div className="print:hidden pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden" role="progressbar" aria-label="Loading page" data-testid="top-progress">
      <div className="top-progress h-full rounded-full bg-primary" />
    </div>
  )
}
