import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { Toaster } from 'sonner'
import { AuthProvider } from './auth/AuthProvider'
import App from './App'
import '@fontsource-variable/fraunces'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './index.css'
import { initPwa } from './lib/pwa'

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <MotionConfig reducedMotion="user">
            <App />
          </MotionConfig>
        </AuthProvider>
      </BrowserRouter>
      <Toaster theme="dark" position="top-center" richColors />
    </QueryClientProvider>
  </StrictMode>,
)
