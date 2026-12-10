import { useEffect, useState } from 'react'
import { NavLink, useLocation, useOutlet } from 'react-router-dom'
import { ErrorBoundary } from './ErrorBoundary'
import { m } from 'motion/react'
import { Lock, LogOut, type LucideIcon } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { Avatar, cx } from './ui'
import { CelebrationHost } from './celebrate'
import { PromptBanner, usePushSync } from './prompts'
import { TRACK_BY_ID } from '../content'
import { roleLabel } from '../lib/perms'
import { ThemeToggle } from './ThemeControls'
import { prefetchLikely, prefetchRoute } from '../routes'
import { useSnapshot } from '../lib/snapshot'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  badge?: number
  locked?: boolean
  end?: boolean
  /** Label in the mobile bottom bar. */
  short?: string
  /** Leave out of the mobile bottom bar (still in the desktop sidebar). */
  desktopOnly?: boolean
}

export function Layout({ nav }: { nav: NavItem[] }) {
  const { profile, signOut } = useAuth()
  const loc = useLocation()
  const t = profile?.track_id ? TRACK_BY_ID[profile.track_id] : null
  usePushSync()
  useSnapshot(loc.pathname, profile?.id, profile?.role === 'student')
  // Menu pages are small chunks: fetch them once the first page is idle, so taps open instantly.
  useEffect(() => { prefetchLikely([...nav.map((n) => n.to), ...(profile?.role === 'student' ? ['/app/level/'] : ['/admin/students/'])]) }, [nav, profile?.role])

  return (
    <div className="flex min-h-full">
      {/* Desktop sidebar */}
      <aside className="print:hidden sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/[0.09] bg-ink-850 p-4 lg:flex">
        <div className="ajrak -mx-4 -mt-4 border-b border-white/[0.09] px-4 pt-5 pb-4"><Brand /></div>
        <nav className="-mx-1 mt-5 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              onPointerEnter={() => prefetchRoute(n.to)}
              end={n.end}
              className={({ isActive }) =>
                cx(
                  'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                  isActive ? 'text-ink-100' : 'text-ink-300 hover:bg-white/[0.05] hover:text-ink-100',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <m.span layoutId="nav-active" className="absolute inset-0 rounded-xl border-l-[3px] border-primary bg-violet-500/10" transition={{ type: 'spring', damping: 34, stiffness: 420 }} />
                  )}
                  <n.icon size={18} className="relative" />
                  <span className="relative flex-1">{n.label}</span>
                  {n.locked && <Lock size={13} className="relative text-ink-400" aria-label="Locked" />}
                  {!!n.badge && (
                    <m.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="relative rounded-md bg-rose-500 px-1.5 py-0.5 font-mono text-[11px] font-bold text-paper">
                      {n.badge}
                    </m.span>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        {profile && (
          <div className="flex items-center gap-2 border-t border-white/[0.09] pt-3">
            <Avatar name={profile.full_name} from={t?.from} to={t?.to} id={profile.id} v={profile.avatar_version} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{profile.full_name}</div>
              <div className="truncate text-xs text-ink-400">{profile.role === 'student' ? t?.title : roleLabel(profile.role)}</div>
            </div>
            <ThemeToggle />
            <button onClick={signOut} className="rounded-lg p-2 text-ink-300 hover:bg-white/[0.08] hover:text-ink-100" title="Sign out" aria-label="Sign out">
              <LogOut size={16} />
            </button>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="print:hidden sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.09] bg-ink-900 px-4 py-3 lg:hidden">
          <Brand small />
          <div className="flex items-center gap-1">
          <ThemeToggle />
          {profile && (
            <button onClick={signOut} className="flex items-center gap-2 rounded-lg p-1.5 text-ink-300" aria-label="Sign out">
              <Avatar name={profile.full_name} size={30} from={t?.from} to={t?.to} id={profile.id} v={profile.avatar_version} />
              <LogOut size={16} />
            </button>
          )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-12 print:max-w-none print:p-0">
          <PromptBanner />
          {/* CSS slide only (no fade): content is visible from the first frame, so LCP is not delayed. */}
          <div key={loc.pathname} className="page-in">
            <ErrorBoundary><FrozenOutlet /></ErrorBoundary>
          </div>
        </main>

        {/* Mobile bottom nav */}
        <nav className="print:hidden fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-white/[0.09] bg-ink-850 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
          {nav.filter((n) => !n.desktopOnly).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              onPointerEnter={() => prefetchRoute(n.to)}
              end={n.end}
              className={({ isActive }) => cx('relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold', isActive ? 'text-violet-200' : 'text-ink-400')}
            >
              {({ isActive }) => (
                <>
                  {isActive && <m.span layoutId="mnav-active" className="absolute inset-0 rounded-xl bg-violet-500/10" />}
                  <n.icon size={20} className="relative" />
                  <span className="relative truncate">{n.short ?? n.label}</span>
                  {!!n.badge && <span className="absolute top-0 right-[22%] h-2 w-2 rounded-full bg-rose-500" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
      <CelebrationHost />
    </div>
  )
}

export function Brand({ small, onDark }: { small?: boolean; onDark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/favicon.svg?v=2" alt="" className={small ? 'h-7 w-7' : 'h-9 w-9'} />
      <div className="leading-tight">
        <div className={cx('font-display font-semibold tracking-tight', small ? 'text-base' : 'text-lg')}>Incubation LMS</div>
        {!small && <div className={cx('font-mono text-[11px]', onDark ? 'text-[#B9C1DC]' : 'text-ink-400')}>Roadmaps that land jobs</div>}
      </div>
    </div>
  )
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-300">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

/** Keeps the exiting page's content fixed while it animates out (otherwise it would render the new route twice). */
function FrozenOutlet() {
  const outlet = useOutlet()
  const [frozen] = useState(outlet)
  return frozen
}
