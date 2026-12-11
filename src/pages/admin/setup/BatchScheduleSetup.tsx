import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Clock, Save } from 'lucide-react'
import { useBatchSchedules, useSaveSchedule, type BatchScheduleRow } from '../../../lib/queries'
import { WEEKDAYS } from '../../../lib/attendance'
import { batchLabel, useCan } from '../../../lib/perms'
import { errorMessage } from '../../../lib/supabase'
import { cx } from '../../../components/ui'
import { Busy } from '../../../components/Busy'

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')
type Form = { att_start: string; att_end: string; att_late_after: string; remind_1: string; remind_2: string; att_days: number[] }

/** Class days, window, late time and the two reminders, one card per batch the trainer looks after. */
export function BatchScheduleSetup() {
  const q = useBatchSchedules()
  const { batches } = useCan()
  if (q.isLoading || q.data === null) return null // before the SQL runs, AttendanceSetup shows the shared window
  if (q.error) return <div className="card mt-5 p-5 text-sm text-rose-300">Could not load class times: {errorMessage(q.error)}</div>
  return (
    <div className="card mt-5 p-5">
      <div className="mb-1 flex items-center gap-2 font-bold"><Clock size={18} /> Class times per batch</div>
      <p className="mb-4 text-sm text-ink-400">Pakistan time. Marking after “Late after” counts as late (4 lates in a month shows the “Late comer” badge). Reminders go to students of that batch who have not marked yet.</p>
      <div className="grid gap-4">
        {(q.data ?? []).filter((r) => batches.includes(r.batch)).map((r) => <BatchCard key={r.batch} row={r} />)}
      </div>
    </div>
  )
}

function BatchCard({ row }: { row: BatchScheduleRow }) {
  const save = useSaveSchedule()
  const [f, setF] = useState<Form>({ att_start: '', att_end: '', att_late_after: '', remind_1: '', remind_2: '', att_days: [] })
  useEffect(() => {
    setF({ att_start: hhmm(row.att_start), att_end: hhmm(row.att_end), att_late_after: hhmm(row.att_late_after), remind_1: hhmm(row.remind_1), remind_2: hhmm(row.remind_2), att_days: row.att_days })
  }, [row])
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  const id = (k: string) => `${row.batch}-${k}`

  const submit = () => {
    const { att_start: s, att_end: e, att_late_after: l, remind_1: r1, remind_2: r2 } = f
    if (s && e && s >= e) return toast.error('The opening time must be before the closing time.')
    if (l && ((s && l < s) || (e && l > e))) return toast.error('“Late after” must be between the opening and closing time.')
    for (const r of [r1, r2]) if (r && ((s && r < s) || (e && r >= e))) return toast.error('Reminders must be while attendance is open.')
    if (!f.att_days.length) return toast.error('Pick at least one class day.')
    save.mutate(
      { batch: row.batch, att_days: [...f.att_days].sort(), att_start: s || null, att_end: e || null, att_late_after: l || null, remind_1: r1 || null, remind_2: r2 || null },
      { onSuccess: () => toast.success(`${batchLabel(row.batch)} times saved`), onError: (err) => toast.error(errorMessage(err)) },
    )
  }

  const field = (k: keyof Form, label: string) => (
    <div><label className="label" htmlFor={id(k)}>{label}</label><input id={id(k)} className="input" type="time" value={f[k] as string} onChange={set(k)} /></div>
  )
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4" data-testid={`schedule-${row.batch}`}>
      <div className="mb-3 font-bold">{batchLabel(row.batch)}</div>
      <div className="grid grid-cols-3 gap-3">{field('att_start', 'Opens')}{field('att_end', 'Closes')}{field('att_late_after', 'Late after')}</div>
      <div className="mt-3 grid grid-cols-3 gap-3">{field('remind_1', 'Reminder 1')}{field('remind_2', 'Reminder 2')}</div>
      <div className="label mt-3">Class days</div>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map(([d, l]) => (
          <button key={d} type="button" onClick={() => setF((x) => ({ ...x, att_days: x.att_days.includes(d) ? x.att_days.filter((y) => y !== d) : [...x.att_days, d] }))} className={cx('rounded-lg border px-2.5 py-1 text-sm font-semibold', f.att_days.includes(d) ? 'border-violet-400/50 bg-violet-500/20 text-white' : 'border-white/10 text-ink-400')} aria-pressed={f.att_days.includes(d)}>
            {l}
          </button>
        ))}
      </div>
      <button className="btn-primary mt-4" onClick={submit} disabled={save.isPending}><Busy busy={save.isPending} text="Saving…" icon={<Save size={16} />}>Save {batchLabel(row.batch)} times</Busy></button>
    </div>
  )
}
