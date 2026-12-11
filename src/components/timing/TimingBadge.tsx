import { Clock } from 'lucide-react'
import { cx } from '../ui'
import { rangeText, timingEnded, timingText } from '../../lib/timing'
import type { StudentTiming } from '../../lib/types'

/** Item 16: "Custom timing" chip, so trainers can see the times are approved. `full` also shows the times. */
export function TimingBadge({ t, today, full, className }: { t: StudentTiming; today: string; full?: boolean; className?: string }) {
  const ended = timingEnded(t, today)
  const range = rangeText(t)
  const text = timingText(t.days)
  return (
    <span
      className={cx('chip', ended ? 'bg-white/5 text-ink-400 line-through decoration-1' : 'bg-sky-500/15 text-sky-200', className)}
      title={`Custom timing (approved): ${text}${range ? `, ${range}` : ''}. Reason: ${t.reason}${ended ? '. Ended; the batch timing applies again.' : ''}`}
    >
      <Clock size={11} /> Custom timing{full && <span className="font-normal">: {text}{range && ` · ${range}`} · {t.reason}</span>}
    </span>
  )
}
