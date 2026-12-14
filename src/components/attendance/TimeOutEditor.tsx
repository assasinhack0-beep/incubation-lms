import { useState } from 'react'
import { toast } from 'sonner'
import { LogOut } from 'lucide-react'
import { useSetTimeOut } from '../../lib/queries'
import { inOut } from '../../lib/attendance'
import { errorMessage } from '../../lib/supabase'
import type { AttendanceRow } from '../../lib/types'
import { Busy } from '../Busy'

/** "20:58" in Pakistan time, for a time input. */
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Karachi' })

/** Trainer sets, changes or clears the day's time out, with a note (the server checks scope and writes the audit log). */
export function TimeOutEditor({ studentId, day, current }: { studentId: string; day: string; current?: AttendanceRow }) {
  const set = useSetTimeOut()
  const [time, setTime] = useState(current?.left_at ? hhmm(current.left_at) : '')
  const [note, setNote] = useState(current?.out_note ?? '')
  const io = inOut(current)
  // Only for a present/late day, and only once the time-out SQL is in (the row then has left_at).
  if (!io || !current || !('left_at' in current)) return null
  const save = (t: string | null) =>
    set.mutate({ studentId, day, time: t, note }, {
      onSuccess: () => toast.success(t ? 'Time out saved' : 'Time out cleared'),
      onError: (e) => toast.error(errorMessage(e)),
    })
  return (
    <div className="mt-5 border-t border-white/[0.06] pt-4" data-testid="timeout-editor">
      <div className="flex items-center gap-2 text-sm font-bold"><LogOut size={14} /> Time out</div>
      <p className="mt-1 text-xs text-ink-400">
        {io.in ? `In ${io.in}` : 'Marked by a trainer'}
        {current.left_at ? ` · out ${io.out}${io.hours && ` (${io.hours})`}${current.out_source === 'manual' ? ', set by a trainer' : ''}` : io.noOut ? ' · no time-out' : ' · not timed out yet'}
        {io.early && ' · left early'}
      </p>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="out-time">Out time</label>
          <input id="out-time" type="time" className="input w-36" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div className="min-w-40 flex-1">
          <label className="label" htmlFor="out-note">Note</label>
          <input id="out-note" className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. forgot to time out" />
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        {current.left_at && <button className="btn-ghost" onClick={() => save(null)} disabled={set.isPending}>Clear time out</button>}
        <button className="btn-primary" data-testid="save-out" onClick={() => save(time)} disabled={set.isPending || !time}>
          <Busy busy={set.isPending} text="Saving…">Save time out</Busy>
        </button>
      </div>
    </div>
  )
}
