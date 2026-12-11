import { useState } from 'react'
import { toast } from 'sonner'
import { Clock, Copy, Trash2 } from 'lucide-react'
import { Modal, cx } from '../ui'
import { Err, Form, FormError } from '../Form'
import { useClearTiming, useSetTiming } from '../../lib/queries/timing'
import { errorMessage } from '../../lib/errors'
import { time12 } from '../../lib/attendance'
import { batchLabel } from '../../lib/perms'
import type { BatchSchedule, Profile, StudentTiming } from '../../lib/types'
import { Busy } from '../Busy'

const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
type Row = { on: boolean; arrive: string; late: string; leave: string }
const hhmm = (t: string | null | undefined) => (t ?? '').slice(0, 5)

/** Item 16: trainer sets (or removes) a student's own arrival / late-after / leave times per class day. */
export function TimingModal({ open, onClose, student, sched, current }: {
  open: boolean; onClose: () => void; student: Profile; sched: BatchSchedule; current?: StudentTiming
}) {
  const first = student.full_name.split(' ')[0]
  const [rows, setRows] = useState<Record<number, Row>>(() => Object.fromEntries(sched.att_days.map((d) => {
    const c = current?.days.find((x) => x.dow === d)
    return [d, c ? { on: true, arrive: hhmm(c.arrive), late: hhmm(c.late_after), leave: hhmm(c.leave_at) }
      : { on: !current, arrive: hhmm(sched.att_start), late: hhmm(sched.att_late_after), leave: '' }]
  })))
  const [from, setFrom] = useState(current?.valid_from ?? '')
  const [to, setTo] = useState(current?.valid_to ?? '')
  const [reason, setReason] = useState(current?.reason ?? '')
  const [problem, setProblem] = useState('')
  const save = useSetTiming()
  const clear = useClearTiming()
  const set = (d: number, p: Partial<Row>) => setRows((r) => ({ ...r, [d]: { ...r[d], ...p } }))
  const days = sched.att_days.filter((d) => rows[d]?.on)
  const copyFirst = () => { const f = rows[days[0]]; if (f) setRows((r) => Object.fromEntries(Object.entries(r).map(([d, x]) => [d, x.on ? { ...x, arrive: f.arrive, late: f.late, leave: f.leave } : x]))) }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!days.length) return setProblem('Pick at least one class day.')
    setProblem('')
    save.mutate(
      { studentId: student.id, from: from || null, to: to || null, reason: reason.trim(),
        days: days.map((d) => ({ dow: d, arrive: rows[d].arrive, late_after: rows[d].late || rows[d].arrive, leave: rows[d].leave || null })) },
      { onSuccess: () => { toast.success(`Custom timing saved for ${first}`); onClose() }, onError: (err) => setProblem(errorMessage(err)) },
    )
  }
  const remove = () => clear.mutate(student.id, {
    onSuccess: () => { toast.success(`${first} is back on the ${batchLabel(student.batch!)} batch timing`); onClose() },
    onError: (err) => setProblem(errorMessage(err)),
  })

  return (
    <Modal open={open} onClose={onClose} title={`Class timing for ${first}`} wide>
      <Form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-ink-300">
          {batchLabel(student.batch!)} batch: {time12(sched.att_start)}–{time12(sched.att_end)}, late after {time12(sched.att_late_after)}.
          {' '}On the days you pick, {first}'s own times are used for marking, late, reminders and closing.
        </p>
        <div className="flex flex-col gap-2">
          <div className="hidden grid-cols-[5rem_1fr_1fr_1fr] gap-2 px-1 text-xs font-semibold text-ink-400 sm:grid"><span>Day</span><span>Arrives</span><span>Late after</span><span>Leaves (optional)</span></div>
          {sched.att_days.map((d) => (
            <div key={d} className={cx('grid grid-cols-3 items-center gap-2 rounded-xl border border-white/[0.06] p-2 sm:grid-cols-[5rem_1fr_1fr_1fr]', !rows[d].on && 'opacity-60')}>
              <label className="col-span-3 flex items-center gap-2 text-sm font-semibold sm:col-span-1">
                <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={rows[d].on} onChange={(e) => set(d, { on: e.target.checked })} /> {DAY[d]}
              </label>
              {rows[d].on ? <>
                <div><input id={`tm-a-${d}`} type="time" className="input" required value={rows[d].arrive} onChange={(e) => set(d, { arrive: e.target.value })} aria-label={`${DAY[d]} arrives`} /><Err for={`tm-a-${d}`} /></div>
                <div><input id={`tm-l-${d}`} type="time" className="input" required min={rows[d].arrive || undefined} max={hhmm(sched.att_end) || undefined} value={rows[d].late} onChange={(e) => set(d, { late: e.target.value })} aria-label={`${DAY[d]} late after`} /><Err for={`tm-l-${d}`} /></div>
                <div><input id={`tm-x-${d}`} type="time" className="input" value={rows[d].leave} onChange={(e) => set(d, { leave: e.target.value })} aria-label={`${DAY[d]} leaves`} /></div>
              </> : <span className="col-span-3 text-xs text-ink-400">Batch timing</span>}
            </div>
          ))}
          {days.length > 1 && <button type="button" className="btn-ghost self-start py-1.5 text-xs" onClick={copyFirst}><Copy size={13} /> Same times for all picked days</button>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="tm-from">From (optional)</label><input id="tm-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="label" htmlFor="tm-to">Until (optional)</label><input id="tm-to" type="date" className="input" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /><Err for="tm-to" /></div>
        </div>
        <div>
          <label className="label" htmlFor="tm-reason">Reason</label>
          <input id="tm-reason" className="input" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. College classes until 3 PM this semester" />
          <Err for="tm-reason" />
        </div>
        <p className="text-xs text-ink-400">Leave time is for information; the app does not track check-out. Every change is in the audit log and {first} gets a notification.</p>
        <FormError text={problem} />
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={save.isPending}><Busy busy={save.isPending} text="Saving…" icon={<Clock size={16} />}>Save timing</Busy></button>
          {current && <button type="button" className="btn-ghost text-rose-300" onClick={remove} disabled={clear.isPending}><Busy busy={clear.isPending} text="Saving…" icon={<Trash2 size={15} />}>Use batch timing again</Busy></button>}
        </div>
      </Form>
    </Modal>
  )
}
