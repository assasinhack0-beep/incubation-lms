import { CELL_STYLE } from '../../lib/attendance'
import { cx } from '../ui'
import { PenLine } from 'lucide-react'

export function Legend() {
  return (
    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-400">
      {(['present', 'late', 'absent', 'missed', 'leave', 'open'] as const).map((k) => (
        <span key={k} className="flex items-center gap-1.5"><span className={cx('h-2.5 w-2.5 rounded-sm', CELL_STYLE[k].bg)} />{CELL_STYLE[k].label}</span>
      ))}
      <span className="inline-flex items-center gap-1"><PenLine size={11} /> changed by trainer</span>
    </div>
  )
}
