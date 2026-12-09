import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Bell, BellRing, Download, Smartphone, SquarePlus, X } from 'lucide-react'
import { useAppConfig } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import { dismiss, dismissedRecently, enablePush, isIOS, isStandalone, promptInstall, useCanInstall } from '../../lib/pwa'
import { Spinner, cx } from '../ui'
import { usePushState } from './usePush'
import { IOSInstallModal } from './IOSInstallModal'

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
