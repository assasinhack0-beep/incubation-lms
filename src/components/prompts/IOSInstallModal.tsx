import { Bell, Share, Smartphone, SquarePlus } from 'lucide-react'
import { Modal } from '../ui'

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
