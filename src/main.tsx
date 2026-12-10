import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LazyMotion, MotionConfig } from 'motion/react'
import { Toaster } from 'sonner'
import { AuthProvider } from './auth/AuthProvider'
import App from './App'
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

// The animation engine is a separate chunk, fetched after the first render.
const motionFeatures = () => import('./lib/motionFeatures').then((r) => r.default)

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <LazyMotion features={motionFeatures} strict>
            <MotionConfig reducedMotion="user">
              <App />
            </MotionConfig>
          </LazyMotion>
        </AuthProvider>
      </BrowserRouter>
      <Toaster theme="dark" position="top-center" richColors />
    </QueryClientProvider>
  </StrictMode>,
)
