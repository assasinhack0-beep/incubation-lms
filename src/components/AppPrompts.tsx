import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Bell, BellOff, BellRing, Download, Share, Smartphone, SquarePlus, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth, useMe } from '../auth/AuthProvider'
import { qk, useAppConfig } from '../lib/queries'
import { supabase, errorMessage } from '../lib/supabase'
import {
  disablePush, dismiss, dismissedRecently, enablePush, isIOS, isStandalone, promptInstall, pushState, pushSupported,
  syncPush, useCanInstall, type PushState,
} from '../lib/pwa'
import { Modal, Spinner, cx } from './ui'

/** Keeps this device's push subscription saved for the signed-in person. */
export function usePushSync() {
  const { profile } = useAuth()
  const cfg = useAppConfig()
  const key = cfg.data?.vapid_public_key ?? null
  useEffect(() => {
    if (profile?.id && key) syncPush(profile.id, key).catch(() => {})
  }, [profile?.id, key])
}

function usePushState() {
  const [state, setState] = useState<PushState | null>(null)
  const refresh = () => pushState().then(setState).catch(() => setState('unsupported'))
  useEffect(() => { refresh() }, [])
  return [state, refresh] as const
}

/* ------------------------------------------------------------ banner (one at a time) */

export function PromptBanner() {
  const cfg = useAppConfig()
  const canInstall = useCanInstall()
  const [push, refresh] = usePushState()
  const [iosHelp, setIosHelp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [, force] = useState(0)
  const vapid = cfg.data?.vapid_public_key
  const standalone = isStandalone()

  let kind: 'push' | 'ios' | 'install' | null = null
  if (vapid && push === 'off' && !dismissedRecently('push')) kind = 'push'
  else if (!standalone && isIOS() && !dismissedRecently('install')) kind = 'ios'
  else if (!standalone && canInstall && !dismissedRecently('install')) kind = 'install'

  const close = () => { dismiss(kind === 'push' ? 'push' : 'install'); force((x) => x + 1) }

  const turnOn = async () => {
    setBusy(true)
    try {
      await enablePush(vapid!)
      toast.success('Notifications are on 🔔')
    } catch (e) {
      toast.error(errorMessage(e))
      dismiss('push')
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const content = {
    push: {
      icon: <BellRing size={18} />, color: 'from-violet-500/20 to-fuchsia-500/10 border-violet-400/25',
      text: 'Get a notification when your work is reviewed, a level unlocks, or there is an announcement.',
      action: <button className="btn-primary py-2" onClick={turnOn} disabled={busy}>{busy ? <Spinner /> : <Bell size={15} />} Turn on</button>,
    },
    ios: {
      icon: <Smartphone size={18} />, color: 'from-cyan-500/15 to-violet-500/10 border-cyan-400/25',
      text: 'Install the app on your iPhone to open it in one tap and get notifications.',
      action: <button className="btn-primary py-2" onClick={() => setIosHelp(true)}><SquarePlus size={15} /> How to install</button>,
    },
    install: {
      icon: <Download size={18} />, color: 'from-cyan-500/15 to-violet-500/10 border-cyan-400/25',
      text: 'Install the app for one-tap access, full screen, and notifications.',
      action: <button className="btn-primary py-2" onClick={() => promptInstall().then((ok) => ok && toast.success('Installed 🎉'))}><Download size={15} /> Install the app</button>,
    },
  }

  return (
    <>
      <AnimatePresence>
        {kind && (
          <motion.div
            key={kind}
            initial={{ opacity: 0, y: -8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className={cx('card mb-5 flex flex-wrap items-center gap-3 bg-gradient-to-r p-3 sm:p-4', content[kind].color)}>
              <motion.span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10" animate={{ rotate: [0, -12, 12, -6, 0] }} transition={{ duration: 1.2, delay: 0.6 }}>
                {content[kind].icon}
              </motion.span>
              <p className="min-w-[12rem] flex-1 text-sm text-ink-100">{content[kind].text}</p>
              <div className="flex items-center gap-1">
                {content[kind].action}
                <button className="rounded-lg p-2 text-ink-400 hover:bg-white/10 hover:text-white" onClick={close} aria-label="Not now"><X size={16} /></button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <IOSInstallModal open={iosHelp} onClose={() => setIosHelp(false)} />
    </>
  )
}

export function IOSInstallModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Install on iPhone">
      <ol className="flex flex-col gap-4 text-sm">
        {[
          [<Share size={18} key="s" />, <>Open this site in <b>Safari</b>, then tap the <b>Share</b> button (square with an arrow, at the bottom or top of the screen).</>],
          [<SquarePlus size={18} key="p" />, <>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</>],
          [<Smartphone size={18} key="o" />, <>Open <b>Incubation</b> from your Home Screen and sign in.</>],
          [<Bell size={18} key="b" />, <>Tap <b>Turn on</b> notifications inside the app. (iPhones only allow notifications for installed apps, iOS 16.4 or newer.)</>],
        ].map(([icon, text], i) => (
          <li key={i} className="flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-violet-500/15 text-violet-300">{icon}</span>
            <span className="pt-1.5 text-ink-200">{text}</span>
          </li>
        ))}
      </ol>
      <button className="btn-primary mt-6 w-full" onClick={onClose}>Got it</button>
    </Modal>
  )
}

/* ------------------------------------------------------------ settings cards */

const TYPES: Record<'student' | 'admin', [string, string, string][]> = {
  student: [
    ['review', 'Reviews', 'Task approved, changes requested, trainer feedback'],
    ['level', 'Level unlocked', 'When a trainer approval opens your next level'],
    ['attendance', 'Attendance reminder', 'When attendance opens each class day'],
    ['streak', 'Streak warning', 'At 8 PM if you have not worked today'],
    ['announcement', 'Announcements', 'Messages from your trainers'],
  ],
  admin: [
    ['submissions', 'New submissions', 'At most once an hour, 8 AM – 10 PM'],
    ['summary', 'Daily summary', 'Who is absent and who is stuck (no activity for 3 days)'],
  ],
}

export function NotificationSettings() {
  const me = useMe()
  const qc = useQueryClient()
  const cfg = useAppConfig()
  const [state, refresh] = usePushState()
  const [busy, setBusy] = useState(false)
  const [iosHelp, setIosHelp] = useState(false)
  const off = new Set(me.notify_off ?? [])
  const vapid = cfg.data?.vapid_public_key

  const toggleType = async (t: string) => {
    const next = off.has(t) ? [...off].filter((x) => x !== t) : [...off, t]
    const prev = me
    qc.setQueryData(qk.profile(me.id), { ...me, notify_off: next })
    const { error } = await supabase.from('profiles').update({ notify_off: next }).eq('id', me.id)
    if (error) {
      qc.setQueryData(qk.profile(me.id), prev)
      toast.error(errorMessage(error))
    }
  }

  const device = async (on: boolean) => {
    setBusy(true)
    try {
      if (on) await enablePush(vapid!)
      else await disablePush()
      toast.success(on ? 'Notifications are on for this device' : 'Notifications are off for this device')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const test = async () => {
    const { error } = await supabase.rpc('send_test_push')
    if (error) toast.error(errorMessage(error))
    else toast.success('Test sent. It should arrive in a few seconds.')
  }

  const statusText: Record<PushState, string> = {
    on: 'On for this device',
    off: 'Off for this device',
    blocked: 'Blocked in this browser’s settings. Allow notifications for this site, then come back.',
    unsupported: 'This browser cannot show notifications.',
    'needs-install': 'On iPhone, install the app to your Home Screen first, then turn notifications on from inside the app.',
  }

  return (
    <div className="card mt-5 p-5">
      <div className="mb-1 flex items-center gap-2 font-bold"><Bell size={18} /> Notifications</div>
      {!vapid ? (
        <p className="text-sm text-ink-400">Notifications are not set up yet{me.role === 'admin' ? ' (see “Push notifications setup” below).' : '. Your trainer will switch them on.'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className={cx('flex-1 text-sm', state === 'on' ? 'text-emerald-300' : 'text-ink-300')}>{state ? statusText[state] : '…'}</span>
            {state === 'on' && <button className="btn-ghost py-2" onClick={test}><BellRing size={15} /> Send test</button>}
            {state === 'on' && <button className="btn-ghost py-2" onClick={() => device(false)} disabled={busy}><BellOff size={15} /> Turn off</button>}
            {state === 'off' && <button className="btn-primary py-2" onClick={() => device(true)} disabled={busy}>{busy ? <Spinner /> : <Bell size={15} />} Turn on</button>}
            {state === 'needs-install' && <button className="btn-primary py-2" onClick={() => setIosHelp(true)}><SquarePlus size={15} /> How to install</button>}
          </div>
          <div className="mt-4 flex flex-col divide-y divide-white/[0.05]">
            {TYPES[me.role].map(([t, label, hint]) => (
              <label key={t} className="flex cursor-pointer items-center gap-3 py-2.5">
                <span className="flex-1">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="text-xs text-ink-400">{hint}</span>
                </span>
                <Switch on={!off.has(t)} onChange={() => toggleType(t)} label={label} />
              </label>
            ))}
          </div>
        </>
      )}
      <IOSInstallModal open={iosHelp} onClose={() => setIosHelp(false)} />
    </div>
  )
}

export function InstallCard() {
  const canInstall = useCanInstall()
  const [iosHelp, setIosHelp] = useState(false)
  if (isStandalone()) {
    return <div className="card mt-5 flex items-center gap-2 p-5 text-sm text-emerald-300"><Smartphone size={18} /> You are using the installed app.</div>
  }
  return (
    <div className="card mt-5 p-5">
      <div className="mb-1 flex items-center gap-2 font-bold"><Smartphone size={18} /> Install the app</div>
      <p className="text-sm text-ink-400">Opens in one tap from your home screen, full screen, and can get notifications{pushSupported() ? '' : ' (on iPhone only after installing)'}.</p>
      <div className="mt-3">
        {isIOS() ? (
          <button className="btn-primary" onClick={() => setIosHelp(true)}><SquarePlus size={16} /> How to install on iPhone</button>
        ) : canInstall ? (
          <button className="btn-primary" onClick={() => promptInstall().then((ok) => ok && toast.success('Installed 🎉'))}><Download size={16} /> Install the app</button>
        ) : (
          <p className="text-sm text-ink-300">Use your browser menu (⋮) → <b>Install app</b> or <b>Add to Home screen</b>.</p>
        )}
      </div>
      <IOSInstallModal open={iosHelp} onClose={() => setIosHelp(false)} />
    </div>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={(e) => { e.preventDefault(); onChange() }}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition', on ? 'bg-violet-500' : 'bg-white/10')}
    >
      <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow', on ? 'right-0.5' : 'left-0.5')} />
    </button>
  )
}
