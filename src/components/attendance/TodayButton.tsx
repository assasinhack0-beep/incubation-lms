import { AnimatePresence, m } from 'motion/react'
import { Check, LocateFixed, LogOut, MapPin } from 'lucide-react'
import { CELL_STYLE, inOut } from '../../lib/attendance'
import type { AttendanceRow } from '../../lib/types'
import { Spinner, cx } from '../ui'
import type { Phase } from './useMarkFlow'

/** Today's result, or the "Mark attendance" button with its locating / checking states. */
export function TodayButton({ todayRec, canTry, phase, onClick }: { todayRec?: AttendanceRow; canTry: boolean; phase: Phase; onClick: (e: React.MouseEvent) => void }) {
  return (
          <AnimatePresence mode="wait">
            {todayRec ? (
              <m.div key="done" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cx('flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold', todayRec.status === 'present' ? 'bg-emerald-500/15 text-emerald-200' : todayRec.status === 'late' ? 'bg-orange-500/15 text-orange-200' : todayRec.status === 'leave' ? 'bg-sky-500/15 text-sky-200' : 'bg-rose-500/15 text-rose-200')}>
                {todayRec.status === 'present' || todayRec.status === 'late' ? (
                  <>
                    <m.span initial={{ rotate: -90, scale: 0 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 15 }}>
                      <Check size={18} />
                    </m.span>
                    {todayRec.status === 'late' ? 'Late' : 'Present'} · {new Date(todayRec.marked_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                  </>
                ) : (
                  <>Today: {CELL_STYLE[todayRec.status].label}</>
                )}
              </m.div>
            ) : (
              <m.button key="btn" className="btn-primary" data-testid="mark-in" onClick={onClick} disabled={!canTry || phase !== 'idle'} whileTap={{ scale: 0.95 }}>
                {phase === 'locating' ? (
                  <>
                    <m.span animate={{ scale: [1, 1.3, 1], opacity: [1, 0.5, 1] }} transition={{ duration: 1, repeat: Infinity }}><LocateFixed size={16} /></m.span>
                    Finding your location…
                  </>
                ) : phase === 'sending' ? (
                  <><Spinner /> Checking…</>
                ) : (
                  <><MapPin size={16} /> Mark attendance</>
                )}
              </m.button>
            )}
          </AnimatePresence>
  )
}

/** Under today's result: the Time out button, or how the day ended (out time, hours, left early / no time-out). */
export function TimeOutPart({ todayRec, phase, onClick }: { todayRec?: AttendanceRow; phase: Phase; onClick: (e: React.MouseEvent) => void }) {
  const io = inOut(todayRec)
  // Before the time-out SQL the row has no left_at key at all: show nothing.
  if (!io || !todayRec || !('left_at' in todayRec)) return null
  if (todayRec.left_at || io.noOut)
    return (
      <div data-testid="out-info" className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-ink-300 sm:justify-end">
        {todayRec.left_at ? <span>Out {io.out}{io.hours && ` · ${io.hours}`}</span> : <span className="chip bg-ink-700 text-ink-200">No time-out</span>}
        {io.early && <span className="chip bg-amber-500/15 text-amber-200">Left early</span>}
      </div>
    )
  return (
    <m.button className="btn-ghost justify-center" data-testid="time-out" onClick={onClick} disabled={phase !== 'idle'} whileTap={{ scale: 0.95 }}>
      {phase === 'locating' ? <><LocateFixed size={16} /> Finding your location…</> : phase === 'sending' ? <><Spinner /> Checking…</> : <><LogOut size={16} /> Time out</>}
    </m.button>
  )
}
