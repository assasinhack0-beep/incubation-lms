import { Link } from 'react-router-dom'
import { m } from 'motion/react'
import { AlarmClock, CalendarDays, ChevronLeft, ChevronRight, MapPin, Pencil } from 'lucide-react'
import { CELL_STYLE, addDays, cellKind, dayLabel, inOut, isoDow, schedFor } from '../../../lib/attendance'
import type { OverviewRow } from '../../../lib/types'
import { TRACK_BY_ID } from '../../../content'
import { Avatar, Empty, StatCard, TrackBadge, cx } from '../../../components/ui'
import { joinedDay, type ViewProps } from './shared'
import { useIsEarlyLeaver, useIsLateComer } from '../../../lib/queries'
import { EarlyBadge } from '../../../components/EarlyBadge'
import { LateBadge } from '../../../components/LateBadge'
import { useTimingOf } from '../../../lib/queries/timing'
import { TimingBadge } from '../../../components/timing/TimingBadge'
import { timingActive } from '../../../lib/timing'

/** Everyone on one day: who marked, how far away, and a Change button. */
export function DayView({ day, setDay, today, students, byStudent, cfg, onEdit, loading }: ViewProps & { day: string; setDay: (d: string) => void; onEdit: (s: OverviewRow) => void; loading: boolean }) {
  const list = students.map((s) => {
    const rec = byStudent.get(s.id)?.get(day)
    return { s, rec, kind: cellKind(day, rec, schedFor(cfg, s.batch), joinedDay(s)) }
  })
  const count = (k: string[]) => list.filter((x) => k.includes(x.kind)).length
  const present = count(['present', 'late'])
  const order = { open: 0, missed: 0, absent: 1, leave: 2, late: 3, present: 4, off: 5, before: 6, future: 7 } as const
  const isLate = useIsLateComer()
  const isEarly = useIsEarlyLeaver()
  const timingOf = useTimingOf()
  list.sort((a, b) => order[a.kind] - order[b.kind] || a.s.full_name.localeCompare(b.s.full_name))

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10" onClick={() => setDay(addDays(day, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
        <input type="date" className="input w-auto" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10 disabled:opacity-30" onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="Next day"><ChevronRight size={18} /></button>
        <span className="text-sm font-semibold text-ink-300">{day === today ? 'Today' : dayLabel(day)}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Present" value={present} suffix={` / ${students.length}`} icon={<MapPin size={14} />} accent="#10b981" />
        <StatCard label={day === today ? 'Not marked yet' : 'Absent'} value={count(['open', 'missed', 'absent'])} icon={<CalendarDays size={14} />} accent="#f43f5e" delay={0.05} />
        <StatCard label="Leave" value={count(['leave'])} icon={<CalendarDays size={14} />} accent="#0ea5e9" delay={0.1} />
        <StatCard label="Late" value={count(['late'])} icon={<AlarmClock size={14} />} accent="#fb923c" delay={0.15} />
      </div>
      {!students.some((s) => schedFor(cfg, s.batch).att_days.includes(isoDow(day))) && <p className="mt-3 text-sm text-ink-400">No class is scheduled on this day.</p>}

      {loading ? (
        <div className="mt-5 grid gap-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16" />)}</div>
      ) : students.length === 0 ? (
        <div className="mt-5"><Empty icon="students" title="No active students in this batch" /></div>
      ) : (
        <div className="mt-5 flex flex-col gap-2">
          {list.map(({ s, rec, kind }, i) => {
            const meta = s.track_id ? TRACK_BY_ID[s.track_id] : null
            return (
              <m.div key={s.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.3) }} className="card flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-3" data-testid="att-row">
                <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                <Avatar name={s.full_name} size={36} from={meta?.from} to={meta?.to} id={s.id} v={s.avatar_version} />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <Link to={`/admin/students/${s.id}`} className="max-w-full truncate font-bold hover:underline">{s.full_name}</Link>
                    {isLate(s.id) && <LateBadge />}
                    {isEarly(s.id) && <EarlyBadge />}
                    {(() => { const t = timingOf(s.id); const d = t && timingActive(t, day) && t.days.find((x) => x.dow === isoDow(day))
                      return t && d ? <TimingBadge t={{ ...t, days: [d] }} today={today} full /> : null })()}
                  </div>
                  <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-ink-400" data-testid="chip-row">
                    <TrackBadge id={s.track_id} />
                    {s.batch && <span className="capitalize">{s.batch}</span>}
                    {rec?.source === 'gps' && rec.distance_m != null && <span>· in {new Date(rec.marked_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' })} · {rec.distance_m} m away (±{rec.accuracy_m} m)</span>}
                    {(() => { const io = inOut(rec); return io && (io.out || io.noOut) ? (
                      <>
                        {io.out && <span data-testid="att-out">· out {io.out}{io.hours && ` · ${io.hours}`}</span>}
                        {io.early && <span className="chip bg-amber-500/15 text-amber-200">Left early</span>}
                        {io.noOut && <span className="chip bg-ink-700 text-ink-200">No time-out</span>}
                      </>
                    ) : null })()}
                    {rec?.source === 'manual' && <span>· set by trainer</span>}
                    {rec?.note && <span className="italic">· “{rec.note}”</span>}
                  </div>
                </div>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-2 pl-12 sm:justify-end sm:pl-0">
                  <span className={cx('chip px-3 py-1 text-xs', CELL_STYLE[kind].bg, CELL_STYLE[kind].text ?? 'text-ink-100')} data-testid="att-status">{CELL_STYLE[kind].label || '—'}</span>
                  <button className="btn-ghost shrink-0 py-1.5" onClick={() => onEdit(s)} aria-label={`Change attendance for ${s.full_name}`}><Pencil size={14} /> Change</button>
                </div>
              </m.div>
            )
          })}
        </div>
      )}
    </div>
  )
}
