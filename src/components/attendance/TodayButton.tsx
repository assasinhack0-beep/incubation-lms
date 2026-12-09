import { AnimatePresence, motion } from 'motion/react'
import { Check, LocateFixed, MapPin } from 'lucide-react'
import { CELL_STYLE } from '../../lib/attendance'
import type { AttendanceRow } from '../../lib/types'
import { Spinner, cx } from '../ui'
import type { Phase } from './useMarkFlow'

/** Today's result, or the "Mark attendance" button with its locating / checking states. */
export function TodayButton({ todayRec, canTry, phase, onClick }: { todayRec?: AttendanceRow; canTry: boolean; phase: Phase; onClick: (e: React.MouseEvent) => void }) {
  return (
          <AnimatePresence mode="wait">
            {todayRec ? (
              <motion.div key="done" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cx('flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold', todayRec.status === 'present' ? 'bg-emerald-500/15 text-emerald-200' : todayRec.status === 'late' ? 'bg-orange-500/15 text-orange-200' : todayRec.status === 'leave' ? 'bg-sky-500/15 text-sky-200' : 'bg-rose-500/15 text-rose-200')}>
                {todayRec.status === 'present' || todayRec.status === 'late' ? (
                  <>
                    <motion.span initial={{ rotate: -90, scale: 0 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 15 }}>
                      <Check size={18} />
                    </motion.span>
                    {todayRec.status === 'late' ? 'Late' : 'Present'} · {new Date(todayRec.marked_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                  </>
                ) : (
                  <>Today: {CELL_STYLE[todayRec.status].label}</>
                )}
              </motion.div>
            ) : (
              <motion.button key="btn" className="btn-primary" onClick={onClick} disabled={!canTry || phase !== 'idle'} whileTap={{ scale: 0.95 }}>
                {phase === 'locating' ? (
                  <>
                    <motion.span animate={{ scale: [1, 1.3, 1], opacity: [1, 0.5, 1] }} transition={{ duration: 1, repeat: Infinity }}><LocateFixed size={16} /></motion.span>
                    Finding your location…
                  </>
                ) : phase === 'sending' ? (
                  <><Spinner /> Checking…</>
                ) : (
                  <><MapPin size={16} /> Mark attendance</>
                )}
              </motion.button>
            )}
          </AnimatePresence>
  )
}
