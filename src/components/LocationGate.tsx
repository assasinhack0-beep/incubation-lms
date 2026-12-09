import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, LogOut, MapPin, RefreshCw, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { useAppConfig } from '../lib/queries'
import { useLocationPermission } from '../lib/locationPermission'
import { Brand } from './Layout'
import { PageLoader, Spinner, cx } from './ui'

type Guide = 'chrome-android' | 'samsung' | 'iphone-safari' | 'iphone-app' | 'desktop'

const GUIDES: Record<Guide, { label: string; steps: ReactNode[] }> = {
  'chrome-android': {
    label: 'Chrome on Android',
    steps: [
      <>Tap the icon to the <b>left of the web address</b> (⚙ / 🔒).</>,
      <>Tap <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.</>,
      <>Not listed? Android <b>Settings → Apps → Chrome → Permissions → Location → Allow</b>.</>,
      <>Make sure the phone’s <b>Location</b> is on (swipe down from the top).</>,
      <>Come back here and tap <b>Check again</b>.</>,
    ],
  },
  samsung: {
    label: 'Samsung Internet',
    steps: [
      <>Tap the <b>menu (≡)</b> at the bottom right → <b>Settings</b>.</>,
      <><b>Sites and downloads</b> → <b>Site permissions</b> → <b>Location</b>, find this site and allow it (or remove it from the blocked list).</>,
      <>Also check Android <b>Settings → Apps → Samsung Internet → Permissions → Location → Allow</b>.</>,
      <>Turn the phone’s <b>Location</b> on, come back and tap <b>Check again</b>.</>,
    ],
  },
  'iphone-safari': {
    label: 'iPhone · Safari',
    steps: [
      <>Open <b>Settings → Privacy & Security → Location Services</b> and turn it <b>on</b>.</>,
      <>Scroll down to <b>Safari Websites</b> → choose <b>While Using the App</b> (and keep <b>Precise Location</b> on).</>,
      <>Back in Safari, tap <b>aA</b> in the address bar → <b>Website Settings</b> → <b>Location</b> → <b>Allow</b> (or <b>Ask</b>).</>,
      <>Reload this page and tap <b>Allow location</b>.</>,
    ],
  },
  'iphone-app': {
    label: 'iPhone · installed app',
    steps: [
      <>The Home Screen app uses Safari’s setting: <b>Settings → Privacy & Security → Location Services → Safari Websites → While Using the App</b>.</>,
      <>Also check <b>Settings → Apps → Safari → Location</b> is <b>Ask</b> or <b>Allow</b>.</>,
      <>Close the app fully (swipe it up from the app switcher) and open it again.</>,
      <>Tap <b>Allow location</b> when asked.</>,
    ],
  },
  desktop: {
    label: 'Chrome / Edge on a computer',
    steps: [
      <>Click the icon to the <b>left of the web address</b> (⚙ / 🔒).</>,
      <>Switch <b>Location</b> on (or <b>Site settings → Location → Allow</b>).</>,
      <>If it is still blocked, check your computer’s settings: Windows <b>Settings → Privacy & security → Location</b>; Mac <b>System Settings → Privacy & Security → Location Services → Chrome</b>.</>,
      <>Reload the page.</>,
    ],
  },
}

function guessGuide(): Guide {
  const ua = navigator.userAgent
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios) {
    const standalone = (navigator as unknown as { standalone?: boolean }).standalone || window.matchMedia?.('(display-mode: standalone)').matches
    return standalone ? 'iphone-app' : 'iphone-safari'
  }
  if (/samsungbrowser/i.test(ua)) return 'samsung'
  if (/android/i.test(ua)) return 'chrome-android'
  return 'desktop'
}

/**
 * Students can use the app only after allowing location (attendance is checked by
 * location). Trainers are never gated. Being away from the center is fine.
 */
export function LocationGate({ children }: { children: ReactNode }) {
  const { profile, signOut } = useAuth()
  const cfg = useAppConfig()
  const applies = profile?.role === 'student' && !!cfg.data?.att_configured
  const { state, request, asking, recheck } = useLocationPermission(applies)
  const [guide, setGuide] = useState<Guide>(guessGuide)
  const [helpOpen, setHelpOpen] = useState(false)

  if (profile?.role === 'student' && cfg.isLoading) return <PageLoader />
  if (!applies || state === 'granted' || state === 'unsupported') return <>{children}</>
  if (state === 'checking') return <PageLoader />

  const denied = state === 'denied'
  const open = denied || helpOpen

  return (
    <div className="min-h-full px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-lg">
        <Brand />
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card mt-8 p-6 sm:p-8" role="region" aria-labelledby="loc-title">
          <div className="relative mx-auto grid h-20 w-20 place-items-center">
            <motion.span className="absolute inset-0 rounded-full bg-emerald-400/20" animate={{ scale: [1, 1.5], opacity: [0.6, 0] }} transition={{ duration: 1.8, repeat: Infinity }} />
            <motion.span className="relative grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-cyan-400 text-white shadow-lg shadow-emerald-500/30" animate={{ y: [0, -4, 0] }} transition={{ duration: 2, repeat: Infinity }}>
              <MapPin size={30} />
            </motion.span>
          </div>
          <h1 id="loc-title" className="mt-5 text-center text-2xl font-extrabold">
            {denied ? 'Location is blocked' : 'Allow location to continue'}
          </h1>
          <p className="mt-2 text-center text-sm text-ink-300">
            {denied
              ? 'Your browser is blocking location for this app. Follow the steps below to allow it, then tap Check again.'
              : 'Attendance at the center is checked by location, so the app needs your permission once.'}
          </p>

          <ul className="mt-5 flex flex-col gap-2.5 text-sm text-ink-200">
            {[
              'We read your location only when you tap “Mark attendance”.',
              'Your location is never stored or tracked. Only the distance from the center is saved with your attendance.',
              'You can still study from home: being away from the center is fine.',
            ].map((t) => (
              <li key={t} className="flex gap-2.5"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-emerald-300" /> {t}</li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col gap-2">
            <button className="btn-primary w-full py-3" onClick={() => request()} disabled={asking}>
              {asking ? <Spinner /> : <MapPin size={17} />} {asking ? 'Waiting for your answer…' : denied ? 'Try again' : 'Allow location'}
            </button>
            {denied && (
              <button className="btn-ghost w-full" onClick={() => recheck()}><RefreshCw size={15} /> Check again</button>
            )}
          </div>

          <div className="mt-6 border-t border-white/[0.06] pt-4">
            <button className="flex w-full items-center justify-between text-sm font-semibold text-ink-200" onClick={() => setHelpOpen((v) => !v)} aria-expanded={open}>
              {denied ? 'How to allow location' : 'Blocked it by mistake? How to fix it'}
              <motion.span animate={{ rotate: open ? 180 : 0 }}><ChevronDown size={17} /></motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Your browser">
                    {(Object.keys(GUIDES) as Guide[]).map((g) => (
                      <button key={g} role="tab" aria-selected={guide === g} onClick={() => setGuide(g)} className={cx('rounded-lg border px-2.5 py-1 text-xs font-semibold', guide === g ? 'border-violet-400/50 bg-violet-500/20 text-white' : 'border-white/10 text-ink-400 hover:text-ink-200')}>
                        {GUIDES[g].label}
                      </button>
                    ))}
                  </div>
                  <ol className="mt-3 flex flex-col gap-2.5 text-sm text-ink-200" role="tabpanel">
                    {GUIDES[guide].steps.map((s, i) => (
                      <li key={i} className="flex gap-2.5">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-violet-500/20 text-xs font-bold text-violet-200">{i + 1}</span>
                        <span className="pt-0.5">{s}</span>
                      </li>
                    ))}
                  </ol>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
        <button className="mx-auto mt-6 flex items-center gap-1.5 text-sm text-ink-400 hover:text-white" onClick={signOut}><LogOut size={15} /> Sign out</button>
      </div>
    </div>
  )
}
