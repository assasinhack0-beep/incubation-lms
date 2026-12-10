import { StrictMode, type ReactNode } from 'react'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { LazyMotion, MotionConfig } from 'motion/react'
import { Toaster } from 'sonner'
import { AuthProvider } from './auth/AuthProvider'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { OfflineBanner } from './components/OfflineBanner'

// The animation engine is a separate chunk, fetched after the first render.
const motionFeatures = () => import('./lib/motionFeatures').then((r) => r.default)

/** The whole app below the router. Shared by main.tsx and the build-time prerender of the sign-in
 *  page (scripts/prerender.mjs), so the static HTML matches the first client render exactly
 *  and can be hydrated in place. */
export function Root({ client, Router }: { client: QueryClient; Router: (p: { children: ReactNode }) => ReactNode }) {
  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <Router>
          <AuthProvider>
            <LazyMotion features={motionFeatures} strict>
              <MotionConfig reducedMotion="user">
                <ErrorBoundary><App /></ErrorBoundary>
              </MotionConfig>
            </LazyMotion>
          </AuthProvider>
        </Router>
        <OfflineBanner />
        <Toaster theme="dark" position="top-center" richColors />
      </QueryClientProvider>
    </StrictMode>
  )
}
