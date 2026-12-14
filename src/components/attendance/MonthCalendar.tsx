import { useState } from 'react'
import { m } from 'motion/react'
import { ChevronLeft, ChevronRight, PenLine } from 'lucide-react'
import { useAppConfig, useAttendance } from '../../lib/queries'
import type { Batch } from '../../lib/types'
import { CELL_STYLE, schedFor, attendanceStats, cellKind, dayLabel, daysBetween, isoDow, monthEnd, monthLabel, monthStart, outStats, pctText, pkDay, shiftMonth, timesText } from '../../lib/attendance'
import { cx } from '../ui'
import { Legend } from './Legend'
import { OverrideModal } from './OverrideModal'

/** One student's month. Trainers can click a day to change it. */
export function MonthCalendar({ studentId, batch, joined, studentName, editable }: { studentId: string; batch?: Batch | null; joined: string; studentName?: string; editable?: boolean }) {
  const cfg = useAppConfig()
  const today = cfg.data?.today ?? pkDay()
  const [month, setMonth] = useState(monthStart(today))
  const end = monthEnd(month)
  const att = useAttendance(studentId, month, end)
  const [edit, setEdit] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null) // read-only: tapped day's details (no hover on phones)
  // A student's own config already carries their batch's days; trainers pass the student's batch.
  const c = cfg.data && (batch !== undefined ? schedFor(cfg.data, batch) : cfg.data)
  if (!c) return null
  if (!c.att_configured) return <p className="text-sm text-ink-400">Attendance is not set up yet (Settings → Attendance location).</p>

  const rows = att.data ?? []
  const byDay = new Map(rows.map((r) => [r.day, r]))
  const stats = attendanceStats(rows, month, end, c, joined)
  const os = outStats(rows)
  const days = daysBetween(month, end)
  const lead = isoDow(month) - 1

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <button className="rounded-lg p-1.5 text-ink-300 hover:bg-white/10" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <div className="text-center">
          <div className="font-bold">{monthLabel(month)}</div>
          <div className="text-xs text-ink-400">{pctText(stats.pct)} · {stats.present} present · {stats.absent} absent{stats.leave ? ` · ${stats.leave} leave` : ''}</div>
          {(os.hours || os.early > 0 || os.noOut > 0) && (
            <div className="text-xs text-ink-400" data-testid="month-hours">{[os.hours && `${os.hours} at the center`, os.early && `${os.early} left early`, os.noOut && `${os.noOut} no time-out`].filter(Boolean).join(' · ')}</div>
          )}
        </div>
        <button className="rounded-lg p-1.5 text-ink-300 hover:bg-white/10 disabled:opacity-30" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= monthStart(today)} aria-label="Next month"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-ink-400 uppercase">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i}>{d}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => <div key={`l${i}`} />)}
        {days.map((d, i) => {
          const rec = byDay.get(d)
          const k = cellKind(d, rec, c, joined)
          const canEdit = editable && d <= today
          return (
            <m.button
              key={d}
              type="button"
              disabled={editable ? !canEdit : k === 'future' || k === 'before'}
              onClick={() => (canEdit ? setEdit(d) : setInfo(d))}
              aria-pressed={!editable ? info === d : undefined}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.008 }}
              title={`${dayLabel(d)}: ${CELL_STYLE[k].label || '—'}${timesText(rec)}${rec?.note ? ` — ${rec.note}` : ''}${rec?.distance_m != null ? ` (${rec.distance_m} m, ±${rec.accuracy_m} m)` : ''}`}
              className={cx(
                'relative grid aspect-square place-items-center rounded-lg text-xs font-semibold',
                CELL_STYLE[k].bg,
                k === 'future' || k === 'before' || k === 'off' ? 'text-ink-400' : CELL_STYLE[k].text ?? 'text-ink-100',
                d === today && 'ring-2 ring-white/70',
                canEdit && 'cursor-pointer hover:ring-2 hover:ring-violet-400',
                !editable && 'cursor-default', // read-only calendar, not a disabled control
              )}
            >
              {Number(d.slice(8))}
              {rec?.source === 'manual' && <span className="absolute top-0.5 right-1 opacity-80"><PenLine size={8} /></span>}
            </m.button>
          )
        })}
      </div>
      {!editable && info && (() => {
        const rec = byDay.get(info)
        return <p className="mt-3 rounded-lg bg-white/[0.04] px-3 py-2 text-sm text-ink-200" data-testid="day-info" aria-live="polite">
          <b>{dayLabel(info)}</b>: {CELL_STYLE[cellKind(info, rec, c, joined)].label || 'Nothing recorded'}{timesText(rec)}{rec?.note ? ` — ${rec.note}` : ''}{rec?.distance_m != null ? ` (${rec.distance_m} m from the center, ±${rec.accuracy_m} m)` : ''}
        </p>
      })()}
      <Legend />
      {editable && (
        <OverrideModal
          open={!!edit}
          onClose={() => setEdit(null)}
          studentId={studentId}
          studentName={studentName ?? 'Student'}
          day={edit ?? today}
          current={edit ? byDay.get(edit) : undefined}
        />
      )}
    </div>
  )
}
