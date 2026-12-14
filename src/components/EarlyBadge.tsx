import { LogOut } from 'lucide-react'
import { cx } from './ui'

/** Shown to everyone for students with 4+ early time-outs this month. Resets each month. */
export function EarlyBadge({ early, className }: { early?: number; className?: string }) {
  return (
    <span className={cx('chip bg-amber-500/15 text-amber-200', className)} title={`Leaves early: ${early ?? '4+'} early time-outs this month`} data-testid="early-badge">
      <LogOut size={11} /> Leaves early
    </span>
  )
}
