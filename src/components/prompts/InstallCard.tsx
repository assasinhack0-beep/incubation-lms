import { useState } from 'react'
import { toast } from 'sonner'
import { Download, Smartphone, SquarePlus } from 'lucide-react'
import { isIOS, isStandalone, promptInstall, pushSupported, useCanInstall } from '../../lib/pwa'
import { IOSInstallModal } from './IOSInstallModal'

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
