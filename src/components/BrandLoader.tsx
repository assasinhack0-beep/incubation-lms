import { Spinner } from './ui'

/* Item 21: short branded full-screen loader (Ajrak mark, gentle pulse; still under reduced motion).
   Fades in after a moment, so a fast load never flashes it. Also blocks the screen while signing out. */
export function BrandLoader({ label = 'Loading your account…' }: { label?: string }) {
  return (
    <div className="brand-loader fixed inset-0 z-[100] grid place-items-center bg-ink-900" role="status" aria-live="polite" aria-busy="true" data-testid="brand-loader">
      <div className="flex flex-col items-center gap-4">
        <img src="/favicon.svg?v=2" alt="" width={64} height={64} className="brand-pulse h-16 w-16 rounded-2xl" />
        <p className="flex items-center gap-2 text-sm font-medium text-ink-300"><Spinner className="h-4 w-4" />{label}</p>
      </div>
    </div>
  )
}
