import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { m, AnimatePresence } from 'motion/react'
import { Lock, MoreHorizontal, X } from 'lucide-react'
import { cx } from './ui'
import { prefetchRoute } from '../routes'
import type { NavItem } from './Layout'

/* Item 20: the phone / installed-app nav is built from the same list as the desktop sidebar, so every page
   in the sidebar is reachable on a phone too. Up to 5 items: all are tabs. More: the first 4 are tabs and a
   "More" tab opens a sheet with the rest (same permissions, same badges). */
const MAX_TABS = 5

export function splitNav(nav: NavItem[]) {
  return nav.length <= MAX_TABS ? { tabs: nav, more: [] as NavItem[] } : { tabs: nav.slice(0, MAX_TABS - 1), more: nav.slice(MAX_TABS - 1) }
}

const isOn = (n: NavItem, path: string) => (n.end ? path === n.to : path === n.to || path.startsWith(n.to + '/'))

export function MobileNav({ nav }: { nav: NavItem[] }) {
  const { tabs, more } = splitNav(nav)
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const moreBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); moreBtn.current?.focus() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const moreOn = more.some((n) => isOn(n, loc.pathname))
  const moreBadge = more.reduce((a, n) => a + (n.badge ?? 0), 0)
  const tab = (on: boolean) => cx('relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold', on ? 'text-violet-200' : 'text-ink-400')

  return (
    <>
      <nav data-testid="mobile-nav" aria-label="Main" className="print:hidden fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-white/[0.09] bg-ink-850 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
        {tabs.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onPointerEnter={() => prefetchRoute(n.to)} aria-label={n.label} className={({ isActive }) => tab(isActive)}>
            {({ isActive }) => (
              <>
                {isActive && <m.span layoutId="mnav-active" className="absolute inset-0 rounded-xl bg-violet-500/10" />}
                <n.icon size={20} className="relative" />
                <span className="relative max-w-full truncate">{n.short ?? n.label}</span>
                {!!n.badge && <span className="absolute top-0 right-[22%] h-2 w-2 rounded-full bg-rose-500" aria-label={`${n.badge} waiting`} />}
              </>
            )}
          </NavLink>
        ))}
        {more.length > 0 && (
          <button ref={moreBtn} type="button" onClick={() => setOpen((o) => !o)} aria-label="More" aria-expanded={open} aria-haspopup="dialog" className={tab(moreOn || open)}>
            {moreOn && <span className="absolute inset-0 rounded-xl bg-violet-500/10" />}
            <MoreHorizontal size={20} className="relative" />
            <span className="relative">More</span>
            {moreBadge > 0 && <span className="absolute top-0 right-[22%] h-2 w-2 rounded-full bg-rose-500" aria-label={`${moreBadge} waiting`} />}
          </button>
        )}
      </nav>

      <AnimatePresence>
        {open && (
          <m.div className="fixed inset-0 z-40 bg-black/55 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <m.div
              role="dialog" aria-modal="true" aria-label="More pages" data-testid="more-sheet"
              className="card absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-b-none p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))]"
              initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} transition={{ type: 'spring', damping: 30, stiffness: 360 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-base font-semibold">More</h2>
                <button type="button" className="rounded-lg p-2 text-ink-300 hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button>
              </div>
              <ul className="grid gap-1">
                {more.map((n) => (
                  <li key={n.to}>
                    <NavLink to={n.to} end={n.end} onClick={() => setOpen(false)}
                      className={({ isActive }) => cx('flex min-h-12 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold', isActive ? 'bg-violet-500/10 text-violet-100' : 'text-ink-200 hover:bg-white/[0.05]')}>
                      <n.icon size={18} />
                      <span className="flex-1">{n.label}</span>
                      {n.locked && <Lock size={13} className="text-ink-400" aria-label="Locked" />}
                      {!!n.badge && <span className="rounded-md bg-rose-500 px-1.5 py-0.5 font-mono text-[11px] font-bold text-paper">{n.badge}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </>
  )
}
