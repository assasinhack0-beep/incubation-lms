import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient } from '@tanstack/react-query'
import { Root } from './Root'
import './fonts.css'
import './index.css'
import { initPwa } from './lib/pwa'
import { prefetchRoute } from './routes'
import { seedProfile, sessionUserId } from './lib/bootCache'
import { loadTrack } from './content'
import { configQuery } from './lib/queries/attendance'
import { progressQuery } from './lib/queries/student'

initPwa()

// After a redeploy, an open tab may ask for code files that no longer exist.
// Reload once to pick up the new version instead of showing a broken page.
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('reloaded-for-update') ?? 0)
  if (Date.now() - last < 10_000) return // avoid reload loops
  e.preventDefault()
  sessionStorage.setItem('reloaded-for-update', String(Date.now()))
  window.location.reload()
})

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Egress-friendly defaults: data is refreshed by mutations (cache patches),
      // explicit "Refresh" buttons, or after staleTime — never on every tab focus.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: 1,
      staleTime: 60_000,
      // Keep unused data around so moving between pages doesn't refetch it.
      gcTime: 30 * 60_000,
    },
  },
})

function start() {
  // Signed in: start the page's code (and the student's roadmap content) now, in parallel with
  // the session check, instead of one after the other.
  const boot = seedProfile(queryClient)
  if (sessionUserId()) {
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
if (el.hasAttribute('data-prerendered') && !document.documentElement.hasAttribute('data-auth')) {
  el.removeAttribute('data-prerendered')
  hydrateRoot(el, tree)
} else {
  if (el.hasAttribute('data-prerendered')) el.textContent = ''
  el.style.visibility = ''
  el.removeAttribute('data-prerendered')
  createRoot(el).render(tree)
}
}

// A saved screen is on its way (index.html): let the browser paint it before the app starts working.
const snap = (window as { __snap?: Promise<void> }).__snap
if (snap) void snap.then(() => requestAnimationFrame(() => setTimeout(start)))
else start()
