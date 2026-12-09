import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { CalendarDays, ChevronLeft, ChevronRight, Download, MapPin, Pencil, RefreshCw, Settings } from 'lucide-react'
import { useAppConfig, useAttendance, useOverview } from '../../lib/queries'
import {
  CELL_STYLE, attendanceStats, cellKind, dayLabel, daysBetween, monthEnd, monthLabel, monthStart, pctText, pkDay, shiftMonth, time12, daysText,
} from '../../lib/attendance'
import type { AttendanceRow, OverviewRow } from '../../lib/types'
import { PageHeader } from '../../components/Layout'
import { Avatar, Empty, PageLoader, StatCard, TrackBadge, cx } from '../../components/ui'
import { Legend, OverrideModal } from '../../components/Attendance'
import { Segment } from './AdminOverview'
import { TRACK_BY_ID } from '../../content'
import { errorMessage } from '../../lib/supabase'

const joinedDay = (s: OverviewRow) => pkDay(new Date(s.created_at))

export default function AdminAttendance() {
  const cfg = useAppConfig()
  const overview = useOverview()
  const today = cfg.data?.today ?? pkDay()
  const [tab, setTab] = useState<'day' | 'month'>('day')
  const [batch, setBatch] = useState<'all' | 'boys' | 'girls'>('all')
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(monthStart(today))
  const viewMonth = tab === 'day' ? monthStart(day) : month
  const att = useAttendance('all', viewMonth, monthEnd(viewMonth), !!cfg.data?.att_configured)
  const [edit, setEdit] = useState<{ s: OverviewRow; day: string } | null>(null)

  const students = useMemo(
    () => (overview.data ?? []).filter((r) => r.role === 'student' && r.is_active && (batch === 'all' || r.batch === batch)).sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [overview.data, batch],
  )
  const byStudent = useMemo(() => {
    const m = new Map<string, Map<string, AttendanceRow>>()
    for (const r of att.data ?? []) {
      if (!m.has(r.student_id)) m.set(r.student_id, new Map())
      m.get(r.student_id)!.set(r.day, r)
    }
    return m
  }, [att.data])

  if (cfg.isLoading || overview.isLoading) return <PageLoader />
  if (overview.error) return <Empty icon="⚠️" title="Could not load" text={errorMessage(overview.error)} />
  const c = cfg.data
  if (!c?.att_configured) {
    return (
      <div>
        <PageHeader title="Attendance" />
        <Empty icon="📍" title="Set the attendance location first" text="Go to the center, open Settings → Attendance location, and tap “Use my current location”.">
          <Link to="/admin/settings" className="btn-primary"><Settings size={16} /> Open Settings</Link>
        </Empty>
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="Attendance" subtitle={`${c.att_place || 'Center'} · ${c.att_radius_m} m radius · ${daysText(c.att_days)}${c.att_start || c.att_end ? ` · ${time12(c.att_start) || '…'}–${time12(c.att_end) || '…'}` : ''}`}>
        <button className="btn-ghost" onClick={() => att.refetch()} disabled={att.isFetching}><RefreshCw size={16} className={cx(att.isFetching && 'animate-spin')} /> Refresh</button>
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Segment value={tab} onChange={setTab} options={[['day', 'Day'], ['month', 'Month']]} />
        <Segment value={batch} onChange={setBatch} options={[['all', 'All'], ['boys', 'Boys'], ['girls', 'Girls']]} />
      </div>

      {tab === 'day' ? (
        <DayView day={day} setDay={setDay} today={today} students={students} byStudent={byStudent} cfg={c} onEdit={(s) => setEdit({ s, day })} loading={att.isLoading} />
      ) : (
        <MonthView month={month} setMonth={setMonth} today={today} students={students} byStudent={byStudent} cfg={c} onEdit={(s, d) => setEdit({ s, day: d })} />
      )}

      <OverrideModal
        open={!!edit}
        onClose={() => setEdit(null)}
        studentId={edit?.s.id ?? ''}
        studentName={edit?.s.full_name ?? ''}
        day={edit?.day ?? today}
        current={edit ? byStudent.get(edit.s.id)?.get(edit.day) : undefined}
      />
    </div>
  )
}

type ViewProps = {
  today: string
  students: OverviewRow[]
  byStudent: Map<string, Map<string, AttendanceRow>>
  cfg: NonNullable<ReturnType<typeof useAppConfig>['data']>
}

function DayView({ day, setDay, today, students, byStudent, cfg, onEdit, loading }: ViewProps & { day: string; setDay: (d: string) => void; onEdit: (s: OverviewRow) => void; loading: boolean }) {
  const list = students.map((s) => {
    const rec = byStudent.get(s.id)?.get(day)
    return { s, rec, kind: cellKind(day, rec, cfg, joinedDay(s)) }
  })
  const count = (k: string[]) => list.filter((x) => k.includes(x.kind)).length
  const present = count(['present'])
  const order = { open: 0, missed: 0, absent: 1, leave: 2, present: 3, off: 4, before: 5, future: 6 } as const
  list.sort((a, b) => order[a.kind] - order[b.kind] || a.s.full_name.localeCompare(b.s.full_name))

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10" onClick={() => setDay(shift(day, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
        <input type="date" className="input w-auto" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10 disabled:opacity-30" onClick={() => setDay(shift(day, 1))} disabled={day >= today} aria-label="Next day"><ChevronRight size={18} /></button>
        <span className="text-sm font-semibold text-ink-300">{day === today ? 'Today' : dayLabel(day)}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Present" value={present} suffix={` / ${students.length}`} icon={<MapPin size={14} />} accent="#10b981" />
        <StatCard label={day === today ? 'Not marked yet' : 'Absent'} value={count(['open', 'missed', 'absent'])} icon={<CalendarDays size={14} />} accent="#f43f5e" delay={0.05} />
        <StatCard label="Leave" value={count(['leave'])} icon={<CalendarDays size={14} />} accent="#0ea5e9" delay={0.1} />
        <StatCard label="Rate" value={students.length ? Math.round((present / students.length) * 100) : 0} suffix="%" icon={<CalendarDays size={14} />} accent="#8b5cf6" delay={0.15} />
      </div>
      {!cfg.att_days.includes(((new Date(`${day}T00:00:00Z`).getUTCDay() || 7))) && <p className="mt-3 text-sm text-ink-400">No class is scheduled on this day.</p>}

      {loading ? (
        <div className="mt-5 grid gap-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16" />)}</div>
      ) : students.length === 0 ? (
        <div className="mt-5"><Empty icon="🎓" title="No active students in this batch" /></div>
      ) : (
        <div className="mt-5 flex flex-col gap-2">
          {list.map(({ s, rec, kind }, i) => {
            const meta = s.track_id ? TRACK_BY_ID[s.track_id] : null
            return (
              <motion.div key={s.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.3) }} className="card flex flex-wrap items-center gap-3 p-3">
                <Avatar name={s.full_name} size={36} from={meta?.from} to={meta?.to} />
                <div className="min-w-0 flex-1">
                  <Link to={`/admin/students/${s.id}`} className="truncate font-bold hover:underline">{s.full_name}</Link>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
                    <TrackBadge id={s.track_id} />
                    {s.batch && <span className="capitalize">{s.batch}</span>}
                    {rec?.source === 'gps' && rec.distance_m != null && <span>· {new Date(rec.marked_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' })} · {rec.distance_m} m away (±{rec.accuracy_m} m)</span>}
                    {rec?.source === 'manual' && <span>· set by trainer</span>}
                    {rec?.note && <span className="italic">· “{rec.note}”</span>}
                  </div>
                </div>
                <span className={cx('chip px-3 py-1 text-xs text-white', CELL_STYLE[kind].bg)}>{CELL_STYLE[kind].label || '—'}</span>
                <button className="btn-ghost py-1.5" onClick={() => onEdit(s)} aria-label={`Change attendance for ${s.full_name}`}><Pencil size={14} /> Change</button>
              </motion.div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const shift = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`)
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}

function MonthView({ month, setMonth, today, students, byStudent, cfg, onEdit }: ViewProps & { month: string; setMonth: (m: string) => void; onEdit: (s: OverviewRow, day: string) => void }) {
  const end = monthEnd(month)
  const days = daysBetween(month, end)
  const rows = students.map((s) => {
    const recs = byStudent.get(s.id) ?? new Map<string, AttendanceRow>()
    const joined = joinedDay(s)
    return { s, recs, joined, stats: attendanceStats([...recs.values()], month, end, cfg, joined) }
  })

  const exportCsv = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
    const head = ['Name', 'Email', 'Batch', 'Field', ...days.map((d) => d.slice(8)), 'Present', 'Absent', 'Leave', 'Attendance %']
    const lines = rows.map(({ s, recs, joined, stats }) => [
      s.full_name, s.email, s.batch ?? '', s.track_id ? TRACK_BY_ID[s.track_id].title : '',
      ...days.map((d) => CELL_STYLE[cellKind(d, recs.get(d), cfg, joined)].short),
      String(stats.present), String(stats.absent), String(stats.leave), stats.pct == null ? '' : String(Math.round(stats.pct * 100)),
    ])
    const csv = '﻿' + [head, ...lines].map((r) => r.map(esc).join(',')).join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `attendance-${month.slice(0, 7)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <span className="min-w-36 text-center font-bold">{monthLabel(month)}</span>
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10 disabled:opacity-30" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= monthStart(today)} aria-label="Next month"><ChevronRight size={18} /></button>
        <button className="btn-ghost ml-auto" onClick={exportCsv} disabled={!rows.length}><Download size={16} /> Export CSV</button>
      </div>
      {rows.length === 0 ? (
        <Empty icon="🎓" title="No active students in this batch" />
      ) : (
        <div className="card overflow-x-auto p-3">
          <table className="w-full border-separate border-spacing-[3px] text-xs">
            <thead>
              <tr className="text-ink-400">
                <th className="sticky left-0 z-10 bg-ink-800 pr-2 text-left font-semibold">Student</th>
                {days.map((d) => <th key={d} className={cx('w-6 min-w-6 font-semibold', d === today && 'text-white')}>{Number(d.slice(8))}</th>)}
                <th className="pl-2 text-right font-semibold">%</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s, recs, joined, stats }) => (
                <tr key={s.id}>
                  <td className="sticky left-0 z-10 max-w-40 truncate bg-ink-800 pr-2 font-semibold">
                    <Link to={`/admin/students/${s.id}`} className="hover:underline">{s.full_name}</Link>
                  </td>
                  {days.map((d) => {
                    const rec = recs.get(d)
                    const k = cellKind(d, rec, cfg, joined)
                    return (
                      <td key={d} className="p-0">
                        <button
                          type="button"
                          disabled={d > today}
                          onClick={() => onEdit(s, d)}
                          title={`${s.full_name}, ${dayLabel(d)}: ${CELL_STYLE[k].label || '—'}${rec?.note ? ` — ${rec.note}` : ''}`}
                          className={cx('grid h-6 w-6 place-items-center rounded-md text-[10px] font-bold text-white/90 hover:ring-2 hover:ring-violet-400 disabled:hover:ring-0', CELL_STYLE[k].bg)}
                        >
                          {rec?.source === 'manual' ? '✎' : ''}
                        </button>
                      </td>
                    )
                  })}
                  <td className={cx('pl-2 text-right font-extrabold tabular-nums', stats.pct != null && stats.pct < 0.75 ? 'text-rose-300' : 'text-ink-100')}>{pctText(stats.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Legend />
        </div>
      )}
    </div>
  )
}
