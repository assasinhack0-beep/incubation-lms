import { AlarmClock } from 'lucide-react'
import { cx } from './ui'

/** Shown to everyone for students with 4+ late days this month. Resets each month. */
export function LateBadge({ lates, className }: { lates?: number; className?: string }) {
  return (
    <span className={cx('chip bg-orange-500/15 text-orange-200', className)} title={`Late comer: ${lates ?? '4+'} late days this month`}>
      <AlarmClock size={11} /> Late comer{lates != null && <span className="font-normal"> · {lates} late</span>}
    </span>
  )
}
