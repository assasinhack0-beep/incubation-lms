import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Eye, Save } from 'lucide-react'
import { useAdminSettings, useSaveSettings } from '../../../lib/queries'
import { errorMessage } from '../../../lib/supabase'

import { Busy } from '../../../components/Busy'

const FIELDS = [
  ['watch_idle_days', 'No activity for (days)', 1, 30],
  ['watch_absent_days', 'Absent in a row (class days)', 1, 14],
  ['watch_lates', 'Late (times in 14 days)', 1, 14],
  ['watch_rejections', 'Sent back (tasks in 14 days)', 1, 20],
] as const
type Key = (typeof FIELDS)[number][0]

/** Student watch: when the evening report runs and what counts as slipping. */
export function WatchSetup() {
  const q = useAdminSettings()
  const save = useSaveSettings()
  const s = q.data
  const [v, setV] = useState<Record<Key, number>>({ watch_idle_days: 3, watch_absent_days: 2, watch_lates: 3, watch_rejections: 3 })
  const [time, setTime] = useState('21:30')
  useEffect(() => {
    if (!s || s.watch_enabled === undefined) return
    setV({ watch_idle_days: s.watch_idle_days!, watch_absent_days: s.watch_absent_days!, watch_lates: s.watch_lates!, watch_rejections: s.watch_rejections! })
    setTime((s.watch_time ?? '21:30').slice(0, 5))
  }, [s])
  if (!s || s.watch_enabled === undefined) return null // watch migration not run yet

  const toggle = () => save.mutate({ watch_enabled: !s.watch_enabled }, { onError: (e) => toast.error(errorMessage(e)) })
  const submit = () => save.mutate({ ...v, watch_time: time }, { onSuccess: () => toast.success('Student watch saved'), onError: (e) => toast.error(errorMessage(e)) })

  return (
    <div className="card mt-5 p-5" data-testid="watch-setup">
      <div className="mb-2 flex items-center gap-2 font-bold"><Eye size={18} /> Student watch</div>
      <p className="text-sm text-ink-300">
        Every evening each trainer gets one push and a dashboard card with their students who are slipping and why. With AI review on,
        Groq writes a short summary and a next step per student. It only gets numbers, never names. Students who reach the absent
        streak, or twice the idle days, trigger a push straight away (at most once a week each).
      </p>
      <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={!!s.watch_enabled} onChange={toggle} disabled={save.isPending} />
        Student watch is {s.watch_enabled ? 'on' : 'off'}
      </label>
      <div className="mt-4 grid gap-3 sm:grid-cols-5">
        <div>
          <label className="label" htmlFor="watch_time">Report time (PKT)</label>
          <input id="watch_time" type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        {FIELDS.map(([k, label, min, max]) => (
          <div key={k}>
            <label className="label" htmlFor={k}>{label}</label>
            <input id={k} type="number" min={min} max={max} className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-400">Outreach dropping = this week below half of last week (when last week had 20+ touches).</p>
      <button className="btn-primary mt-4" onClick={submit} disabled={save.isPending}><Busy busy={save.isPending} text="Saving…" icon={<Save size={16} />}>Save</Busy></button>
    </div>
  )
}
