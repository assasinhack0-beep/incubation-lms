import { AnimatePresence, motion } from 'motion/react'
import { Check } from 'lucide-react'
import type { Task, TrackMeta } from '../../content'
import type { ProgressRow } from '../../lib/types'
import { cx } from '../ui'

/** The round tick on the left of a task, with the floating "+XP" after ticking. */
export function CheckButton({ task, row, meta, done, student, onToggle, xpPop, clearPop }: {
  task: Task; row?: ProgressRow; meta: TrackMeta; done: boolean; student: boolean; onToggle: (e: React.MouseEvent) => void; xpPop: number; clearPop: () => void
}) {
  return (
        <div className="relative pt-0.5">
          <motion.button
            type="button"
            whileTap={student && task.proof === 'check' ? { scale: 0.85 } : undefined}
            onClick={task.proof === 'check' ? onToggle : undefined}
            disabled={!student || task.proof !== 'check' || row?.status === 'approved'}
            aria-label={task.proof !== 'check' ? (done ? 'Approved' : 'Needs proof') : done ? 'Mark as not done' : 'Mark as done'}
            className={cx(
              'grid h-8 w-8 place-items-center rounded-xl border-2 transition',
              (!student || task.proof !== 'check') && 'cursor-default', // status icon, not a control
              done ? 'border-transparent text-white' : 'border-white/15 text-transparent',
              student && task.proof === 'check' && !done && 'hover:border-violet-400/70 hover:bg-violet-500/10',
              task.proof !== 'check' && !done && 'border-dashed',
            )}
            style={done ? { background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` } : undefined}
          >
            <AnimatePresence>
              {done && (
                <motion.span initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }}>
                  <Check size={18} strokeWidth={3.2} />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
          <AnimatePresence>
            {xpPop > 0 && (
              <motion.span
                key={xpPop}
                className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 text-xs font-extrabold whitespace-nowrap text-amber-300"
                initial={{ y: 0, opacity: 1 }}
                animate={{ y: -34, opacity: 0 }}
                transition={{ duration: 1.1 }}
                onAnimationComplete={clearPop}
              >
                +{task.xp} XP
              </motion.span>
            )}
          </AnimatePresence>
        </div>
  )
}
