import { useState } from 'react'
import { toast } from 'sonner'
import { useSetAttendance } from '../../lib/queries'
import { CELL_STYLE, dayLabel } from '../../lib/attendance'
import { errorMessage } from '../../lib/supabase'
import type { AttendanceRow, AttendanceStatus } from '../../lib/types'
import { Modal, cx } from '../ui'
import { Busy } from '../Busy'
import { TimeOutEditor } from './TimeOutEditor'

/** Trainer sets (or clears) one student's attendance for one day, with an optional note. */
export function OverrideModal({ open, onClose, studentId, studentName, day, current }: {
  open: boolean; onClose: () => void; studentId: string; studentName: string; day: string; current?: AttendanceRow
}) {
  return (
    <Modal open={open} onClose={onClose} title={`${studentName} · ${dayLabel(day)}`}>
      {open && <OverrideForm key={`${studentId}${day}`} onClose={onClose} studentId={studentId} day={day} current={current} />}
    </Modal>
  )
}

function OverrideForm({ onClose, studentId, day, current }: { onClose: () => void; studentId: string; day: string; current?: AttendanceRow }) {
  const set = useSetAttendance()
  const [status, setStatus] = useState<AttendanceStatus | null>(current?.status ?? 'present')
  const [note, setNote] = useState(current?.note ?? '')
  const save = () =>
    set.mutate({ studentId, day, status, note }, {
      onSuccess: () => { toast.success(status ? `Marked ${CELL_STYLE[status].label.toLowerCase()}` : 'Cleared'); onClose() },
      onError: (e) => toast.error(errorMessage(e)),
    })
  return (
    <div>
      {current && (
        <p className="mb-3 text-sm text-ink-300">
          Now: <b className="text-ink-100">{CELL_STYLE[current.status].label}</b>
          {current.source === 'gps' && current.distance_m != null && <> · by GPS, {current.distance_m} m away (±{current.accuracy_m} m)</>}
          {current.source === 'manual' && <> · set by a trainer</>}
          {current.note && <> · “{current.note}”</>}
        </p>
      )}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {([['present', 'Present'], ['late', 'Late'], ['absent', 'Absent'], ['leave', 'Leave'], [null, 'Clear']] as const).map(([v, l]) => (
          <button key={l} type="button" onClick={() => setStatus(v)} className={cx('rounded-xl border px-3 py-2 text-sm font-semibold transition', status === v ? 'border-violet-400/60 bg-violet-500/20 text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')}>
            {l}
          </button>
        ))}
      </div>
      <label className="label mt-4" htmlFor="att-note">Note (optional)</label>
      <input id="att-note" className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. GPS problem, was in class" disabled={status === null} />
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={set.isPending}><Busy busy={set.isPending} text="Saving…">Save</Busy></button>
      </div>
      <TimeOutEditor studentId={studentId} day={day} current={current} />
    </div>
  )
}
