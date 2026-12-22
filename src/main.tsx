import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { explain, LoadFailed, onAppError } from './lib/errors'
import { Root } from './Root'
import './fonts.css'
import './index.css'
import { initPwa } from './lib/pwa'
import { logLoadFailure, missingCssAllowed } from './lib/chunks'
import { prefetchRoute } from './routes'
import { seedProfile, sessionUserId } from './lib/bootCache'
import { loadTrack } from './content'
import { configQuery } from './lib/queries/attendance'
import { progressQuery } from './lib/queries/student'
import { seedBoot, startBoot } from './lib/queries/boot'

initPwa()

// A code file failed to load (Vite reports it here before the import fails). Never cancel it: cancelling makes the
// import resolve to undefined, which crashed pages and roadmaps with "reading 'default'" (items 27, 27b). The import's
// own loader (loadModule, lib/chunks.ts) retries, bypasses the cache and recovers; here we only log which file it
// was, and on the very last try let a page open without a stylesheet that will not load.
window.addEventListener('vite:preloadError', (e) => {
  const err = (e as Event & { payload?: unknown }).payload
  logLoadFailure(err, 'preload')
  if (missingCssAllowed() && /Unable to preload CSS/i.test(String((err as Error)?.message ?? ''))) e.preventDefault()
})

const queryClient = new QueryClient({
  // Item 15: one place that sees every failed read and write.
  queryCache: new QueryCache({ onError: (e) => onAppError(e, 'request') }),
  mutationCache: new MutationCache({ onError: (e) => onAppError(e, 'request') }),
  defaultOptions: {
    queries: {
      // Egress-friendly defaults: data is refreshed by mutations (cache patches),
      // explicit "Refresh" buttons, or after staleTime — never on every tab focus.
      refetchOnWindowFocus: false,
      // Back online: only queries that failed or are stale refetch (see OfflineBanner).
      refetchOnReconnect: false,
      // Reads retry with backoff (1 s, 2 s, 4 s), and only for errors a retry can fix
      // (connection, busy server). Never for "no access", "not found" or bad input.
      retry: (n, e) => n < 3 && explain(e).retryable,
      retryDelay: (n) => Math.min(1000 * 2 ** n, 8000),
      staleTime: 60_000,
      // Keep unused data around so moving between pages doesn't refetch it.
      gcTime: 30 * 60_000,
    },
    // Writes are never retried automatically (a retried write could happen twice). They fail fast
    // when offline with a clear message; the few that are safe to queue opt in (see useSaveTask).
    mutations: { retry: 0, networkMode: 'always' },
  },
})

// Crashes outside React (event handlers, timers, promises nobody awaited) are reported too.
window.addEventListener('error', (e) => { if (e.error) onAppError(e.error, 'crash') })
window.addEventListener('unhandledrejection', (e) => onAppError(e.reason, 'crash'))

// A page that could not load its data is shown by the nearest ErrorBoundary; that is expected, not a bug,
// so React need not print it. Real crashes are still printed (and reported by the boundary).
const rootOptions = {
  onCaughtError: (e: unknown, info: { componentStack?: string }) => {
    if (!(e instanceof LoadFailed)) console.error(e, info.componentStack)
  },
}

function start() {
  // Signed in: start the page's code (and the student's roadmap content) now, in parallel with
  // the session check, instead of one after the other.
  const boot = seedProfile(queryClient)
  const uid = sessionUserId()
  if (uid) {
    seedBoot(queryClient, uid) // item 27: last visit's data at once, then...
    startBoot(uid) // ...the first screen's fresh data in one request (lib/queries/boot.ts)
    prefetchRoute(location.pathname !== '/' ? location.pathname : boot?.role === 'student' ? '/app' : boot ? '/admin' : '')
    if (boot?.track_id) loadTrack(boot.track_id).catch(() => {})
    // First-screen data in parallel with the session check (both are cached, so the pages reuse them).
    void queryClient.prefetchQuery(configQuery)
    if (boot?.role === 'student') void queryClient.prefetchQuery(progressQuery(boot.id))
}

const el = document.getElementById('root')!
const tree = <Root client={queryClient} Router={BrowserRouter} />
// Signed-out visitors already see the sign-in page from the build (scripts/prerender.mjs): attach to
// it in place. Everyone else gets a fresh render (over the saved snapshot, if there is one).
if (el.hasAttribute('data-prerendered') && !document.documentElement.hasAttribute('data-auth') && !location.pathname.startsWith('/verify/') && location.pathname !== '/signup') {
  el.removeAttribute('data-prerendered')
  hydrateRoot(el, tree, rootOptions)
} else {
  if (el.hasAttribute('data-prerendered')) el.textContent = ''
  el.style.visibility = ''
  el.removeAttribute('data-prerendered')
  createRoot(el, rootOptions).render(tree)
}
}

// A saved screen is on its way (index.html): let the browser paint it before the app starts working.
const snap = (window as { __snap?: Promise<void> }).__snap
if (snap) void snap.then(() => requestAnimationFrame(() => setTimeout(start)))
else start()
