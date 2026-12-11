import { useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { toast } from 'sonner'
import { Bell, BellRing, Download, Smartphone, SquarePlus, X } from 'lucide-react'
import { useAppConfig } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import { dismiss, dismissedRecently, enablePush, isIOS, isStandalone, promptInstall, useCanInstall } from '../../lib/pwa'
import { cx } from '../ui'
import { usePushState } from './usePush'
import { IOSInstallModal } from './IOSInstallModal'
import { Busy } from '../Busy'

/** One banner at a time: turn on notifications, or install the app. */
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
      toast.success('Notifications are on')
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
      icon: <BellRing size={18} />, color: 'border-violet-400/30', tint: 'var(--color-violet-500)',
      text: 'Get notified when your work is reviewed.',
      action: <button className="btn-primary py-2" onClick={turnOn} disabled={busy}><Busy busy={busy} text="Turning on…" icon={<Bell size={15} />}>Turn on</Busy></button>,
    },
    ios: {
      icon: <Smartphone size={18} />, color: 'border-cyan-400/30', tint: 'var(--color-cyan-500)',
      text: 'Install the app for one-tap access.',
      action: <button className="btn-primary py-2" onClick={() => setIosHelp(true)}><SquarePlus size={15} /> How to install</button>,
    },
    install: {
      icon: <Download size={18} />, color: 'border-cyan-400/30', tint: 'var(--color-cyan-500)',
      text: 'Install the app for one-tap access.',
      action: <button className="btn-primary py-2" onClick={() => promptInstall().then((ok) => ok && toast.success('Installed'))}><Download size={15} /> Install the app</button>,
    },
  }

  return (
    <>
      <AnimatePresence>
        {kind && (
          // Floats above the page (bottom, above the phone menu) instead of pushing it down: it appears
          // after async checks, and inserting it on top would shift the whole page (CLS).
          <m.div
            key={kind}
            role="region"
            aria-label="Suggestion"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="print:hidden fixed inset-x-3 bottom-[5.5rem] z-30 sm:left-auto sm:w-[26rem] lg:right-6 lg:bottom-6"
          >
            <div className={cx('card flex flex-wrap items-center gap-3 border p-3 sm:p-4', content[kind].color)} style={{ background: `color-mix(in srgb, ${content[kind].tint} 10%, var(--ink-800))` }}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10">
                {content[kind].icon}
              </span>
              <p className="min-w-[12rem] flex-1 text-sm text-ink-100">{content[kind].text}</p>
              <div className="flex items-center gap-1">
                {content[kind].action}
                <button className="rounded-lg p-2 text-ink-400 hover:bg-white/10 hover:text-white" onClick={close} aria-label="Not now"><X size={16} /></button>
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>
      <IOSInstallModal open={iosHelp} onClose={() => setIosHelp(false)} />
    </>
  )
}
