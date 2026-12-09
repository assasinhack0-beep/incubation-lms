import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Whether this device lets the app read location. This is about PERMISSION only:
 * no position is kept, stored or sent, and failing to get a GPS fix (no GPS chip,
 * indoors, timeout) still counts as allowed.
 */
export type LocPerm = 'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported'

const KEY = 'loc-perm' // per device: 'granted' | 'denied' (only used where the Permissions API is unreliable)
const ASKED = 'loc-perm-asked' // per launch (sessionStorage)

/** Safari (macOS + every iOS browser, including the installed app) has no reliable geolocation permission query. */
export function needsFallback() {
  const ua = navigator.userAgent
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const safari = /^((?!chrome|chromium|crios|fxios|edg|android|samsungbrowser).)*safari/i.test(ua)
  return ios || safari || !navigator.permissions?.query
}

/** Ask the browser once. Any answer except "denied" means the permission is there. */
function ask(): Promise<'granted' | 'denied'> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'), // the position itself is ignored
      (err) => resolve(err.code === 1 ? 'denied' : 'granted'), // 2 = unavailable, 3 = timeout: permission is fine
      { enableHighAccuracy: false, timeout: 15000, maximumAge: Infinity },
    )
  })
}

export function useLocationPermission(enabled: boolean) {
  const [state, setState] = useState<LocPerm>(enabled ? 'checking' : 'granted')
  const [asking, setAsking] = useState(false)
  const fallback = useRef(needsFallback())

  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator && window.isSecureContext

  const check = useCallback(async () => {
    if (!enabled) return setState('granted')
    if (!supported) return setState('unsupported')
    if (!fallback.current) {
      try {
        const st = await navigator.permissions.query({ name: 'geolocation' })
        setState(st.state)
        st.onchange = () => setState(st.state)
        return
      } catch {
        fallback.current = true
      }
    }
    // Safari path: remember per device; if not granted, ask once per launch.
    const saved = localStorage.getItem(KEY)
    if (saved === 'granted') return setState('granted')
    if (sessionStorage.getItem(ASKED)) return setState(saved === 'denied' ? 'denied' : 'prompt')
    sessionStorage.setItem(ASKED, '1')
    setState('checking')
    const res = await ask()
    localStorage.setItem(KEY, res)
    setState(res)
  }, [enabled, supported])

  useEffect(() => {
    check()
    if (!enabled) return
    // Re-check when the student comes back from the browser/phone settings.
    const again = () => document.visibilityState === 'visible' && check()
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [check, enabled])

  /** From the "Allow location" button (a tap, so browsers show their prompt). */
  const request = useCallback(async () => {
    if (!supported) return
    setAsking(true)
    const res = await ask()
    setAsking(false)
    if (fallback.current) localStorage.setItem(KEY, res)
    setState(res)
    return res
  }, [supported])

  return { state, request, asking, recheck: check }
}
