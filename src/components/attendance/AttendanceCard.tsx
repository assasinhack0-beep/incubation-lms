import { useMemo, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { CalendarDays, CalendarPlus, MapPin, TriangleAlert, Clock } from 'lucide-react'
import { useAppConfig, useAttendance } from '../../lib/queries'
import { CELL_STYLE, addDays, attendanceStats, cellKind, dayLabel, daysBetween, daysText, isoDow, monthStart, pctText, pkDay, pkTime, time12 } from '../../lib/attendance'
import type { AppConfig, AttendanceRow } from '../../lib/types'
import { ProgressRing, cx } from '../ui'
import { MonthCalendar } from './MonthCalendar'
import { TimeOutPart, TodayButton } from './TodayButton'
import { useMarkFlow } from './useMarkFlow'
import { LeaveModal } from './LeaveModal'

/** Student home: this month's %, the last 14 days, and the button to mark today. */
export function AttendanceCard({ studentId, joined, from = '#10b981', to = '#22d3ee' }: { studentId: string; joined: string; from?: string; to?: string }) {
  const cfg = useAppConfig()
  const today = cfg.data?.today ?? pkDay()
  const mStart = monthStart(today)
  const att = useAttendance(studentId, addDays(today, -40) < mStart ? addDays(today, -40) : mStart, today, !!cfg.data?.att_configured)
  const flow = useMarkFlow(cfg.data, [from, to])
  const [cal, setCal] = useState(false)
  const [leave, setLeave] = useState(false)

  const c = cfg.data
  const rows = att.data ?? []
  const todayRec = rows.find((r) => r.day === today)
  const stats = useMemo(() => (c ? attendanceStats(rows, mStart, today, c, joined) : null), [rows, c, mStart, today, joined])

  if (!c?.att_configured) return null

  const classToday = c.att_days.includes(isoDow(today))
  const now = pkTime()
  const early = !!c.att_start && now < c.att_start
  const late = !!c.att_end && now > c.att_end
  const canTry = classToday && !todayRec && !early && !late
  const err = flow.err

  return (
    <section className="card relative mt-5 overflow-hidden p-4 sm:p-5">
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
        <ProgressRing pct={stats?.pct ?? 0} size={72} stroke={7} from={from} to={to}>
          <div className="text-sm font-extrabold">{pctText(stats?.pct)}</div>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-bold"><MapPin size={16} className="text-emerald-300" /> Attendance</div>
          <div className="mt-0.5 text-xs text-ink-300">
            {c.att_place || 'Center'} · {daysText(c.att_days)}
            {c.att_start && c.att_end ? ` · ${time12(c.att_start)}–${time12(c.att_end)}` : c.att_start ? ` · from ${time12(c.att_start)}` : c.att_end ? ` · until ${time12(c.att_end)}` : ''}
            {' '}· this month {pctText(stats?.pct)}
          </div>
          {c.my_timing?.today && (
            <div className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-sky-200" title="Approved by your trainer">
              <Clock size={12} /> Your timing today: on time until {time12(c.att_late_after)}{c.my_timing.leave_at && `, leave ${time12(c.my_timing.leave_at)}`}
            </div>
          )}
          <Last14 rows={rows} c={c} today={today} joined={joined} />
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <TodayButton todayRec={todayRec} canTry={canTry} phase={flow.phase} onClick={flow.go} />
          {classToday && <TimeOutPart todayRec={todayRec} phase={flow.phase} onClick={flow.goOut} />}
          {!todayRec && !canTry && (
            <div className="text-center text-xs text-ink-400 sm:text-right">
              {!classToday ? 'No class today' : early ? `Opens at ${time12(c.att_start)}` : late ? `Closed at ${time12(c.att_end)}` : ''}
            </div>
          )}
          <div className="flex justify-center gap-3 sm:justify-end">
            <button className="text-xs font-semibold text-ink-300 hover:text-white" onClick={() => setCal((v) => !v)}>
              <CalendarDays size={12} className="mr-1 inline" />{cal ? 'Hide calendar' : 'View calendar'}
            </button>
            <button className="text-xs font-semibold text-ink-300 hover:text-white" onClick={() => setLeave(true)}>
              <CalendarPlus size={12} className="mr-1 inline" />Request leave
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {err && (
          <m.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div role="alert" className="relative mt-4 flex gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1">{err}</span>
              <button className="text-xs font-bold underline" onClick={() => flow.setErr(null)}>OK</button>
            </div>
          </m.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {cal && (
          <m.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="relative overflow-hidden">
            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <MonthCalendar studentId={studentId} joined={joined} />
            </div>
          </m.div>
        )}
      </AnimatePresence>
      <LeaveModal open={leave} onClose={() => setLeave(false)} />
    </section>
  )
}

function Last14({ rows, c, today, joined }: { rows: AttendanceRow[]; c: AppConfig; today: string; joined: string }) {
  const byDay = new Map(rows.map((r) => [r.day, r]))
  return (
    <div className="mt-2 flex gap-1" aria-label="Last 14 days">
      {daysBetween(addDays(today, -13), today).map((d, i) => {
        const k = cellKind(d, byDay.get(d), c, joined)
        return (
          <span
            key={d}
            title={`${dayLabel(d)}: ${CELL_STYLE[k].label || '—'}`}
            style={{ animationDelay: `${i * 30}ms` }}
            className={cx('anim-grow-y h-5 flex-1 rounded-[4px] sm:w-3 sm:flex-none', CELL_STYLE[k].bg, d === today && 'ring-1 ring-white/50')}
          />
        )
      })}
    </div>
  )
}
