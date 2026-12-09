import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { CELL_STYLE, attendanceStats, cellKind, dayLabel, daysBetween, monthEnd, monthLabel, monthStart, pctText, shiftMonth } from '../../../lib/attendance'
import type { AttendanceRow, OverviewRow } from '../../../lib/types'
import { TRACK_BY_ID } from '../../../content'
import { Empty, cx } from '../../../components/ui'
import { Legend } from '../../../components/attendance'
import { joinedDay, type ViewProps } from './shared'

/** Everyone x every day of a month, with % per student and CSV export. */
export function MonthView({ month, setMonth, today, students, byStudent, cfg, onEdit }: ViewProps & { month: string; setMonth: (m: string) => void; onEdit: (s: OverviewRow, day: string) => void }) {
  const end = monthEnd(month)
  const days = daysBetween(month, end)
  const rows = students.map((s) => {
    const recs = byStudent.get(s.id) ?? new Map<string, AttendanceRow>()
    const joined = joinedDay(s)
    return { s, recs, joined, stats: attendanceStats([...recs.values()], month, end, cfg, joined) }
  })

  const exportCsv = () => {
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
    const head = ['Name', 'Email', 'Batch', 'Field', ...days.map((d) => d.slice(8)), 'Present (incl. late)', 'Late', 'Absent', 'Leave', 'Attendance %']
    const lines = rows.map(({ s, recs, joined, stats }) => [
      s.full_name, s.email, s.batch ?? '', s.track_id ? TRACK_BY_ID[s.track_id].title : '',
      ...days.map((d) => CELL_STYLE[cellKind(d, recs.get(d), cfg, joined)].short),
      String(stats.present), String(stats.late), String(stats.absent), String(stats.leave), stats.pct == null ? '' : String(Math.round(stats.pct * 100)),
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

