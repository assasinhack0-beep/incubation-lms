import { useCallback, useEffect, useSyncExternalStore } from 'react'

/** Appearance, saved per device. "system" follows the phone / computer setting. */
export type ThemePref = 'light' | 'dark' | 'system'
const KEY = 'theme'
const COLORS = { light: '#F7F3EC', dark: '#14120F' } as const
const media = () => window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

export function getPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

export const resolved = (p: ThemePref): 'light' | 'dark' => (p === 'system' ? (media().matches ? 'dark' : 'light') : p)

/** Same work as the inline script in index.html, after a change. */
export function applyTheme(p: ThemePref = getPref()) {
  const mode = resolved(p)
  document.documentElement.setAttribute('data-theme', mode)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORS[mode])
}

export function setPref(p: ThemePref) {
  try {
    if (p === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, p)
  } catch { /* private mode: still applies for this visit */ }
  applyTheme(p)
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  const m = media()
  const onSystem = () => { if (getPref() === 'system') applyTheme('system'); cb() }
  m.addEventListener('change', onSystem)
  return () => { listeners.delete(cb); m.removeEventListener('change', onSystem) }
}

/** Current preference + the mode actually shown; re-renders on change (also when the system flips). */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, getPref, () => 'system' as ThemePref)
  const mode = useSyncExternalStore(subscribe, () => resolved(getPref()), () => 'light' as const)
  useEffect(() => { applyTheme(pref) }, [pref])
  const toggle = useCallback(() => setPref(resolved(getPref()) === 'dark' ? 'light' : 'dark'), [])
  return { pref, mode, setPref, toggle }
}
