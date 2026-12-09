import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { CalendarDays, Check, ChevronLeft, ChevronRight, LocateFixed, MapPin, TriangleAlert } from 'lucide-react'
import { useAppConfig, useAttendance, useMarkAttendance, useSetAttendance } from '../lib/queries'
import {
  CELL_STYLE, addDays, attendanceStats, cellKind, dayLabel, daysBetween, daysText, getBestPosition, isoDow,
  monthEnd, monthLabel, monthStart, pctText, pkDay, pkTime, shiftMonth, time12,
} from '../lib/attendance'
import { errorMessage } from '../lib/supabase'
import type { AppConfig, AttendanceRow, AttendanceStatus } from '../lib/types'
import { burst } from './celebrate'
import { Modal, ProgressRing, Spinner, cx } from './ui'

/* ------------------------------------------------------------ student card */

type Phase = 'idle' | 'locating' | 'sending'

export function AttendanceCard({ studentId, joined, from = '#10b981', to = '#22d3ee' }: { studentId: string; joined: string; from?: string; to?: string }) {
  const cfg = useAppConfig()
  const today = cfg.data?.today ?? pkDay()
  const mStart = monthStart(today)
  const att = useAttendance(studentId, addDays(today, -40) < mStart ? addDays(today, -40) : mStart, today, !!cfg.data?.att_configured)
  const mark = useMarkAttendance()
  const [phase, setPhase] = useState<Phase>('idle')
  const [err, setErr] = useState<string | null>(null)
  const [cal, setCal] = useState(false)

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

  const go = async (e: React.MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setErr(null)
    setPhase('locating')
    try {
      const fix = await getBestPosition(Math.min(c.att_radius_m / 2, 30))
      setPhase('sending')
      const res = await mark.mutateAsync(fix)
      burst([from, to, '#ffffff'], { x: (rect.left + rect.width / 2) / innerWidth, y: (rect.top + rect.height / 2) / innerHeight })
      toast.success(`Attendance marked ✅ (${res.distance_m} m from ${c.att_place || 'the center'})`)
    } catch (e2) {
      setErr(errorMessage(e2))
    } finally {
      setPhase('idle')
    }
  }

  const last14 = daysBetween(addDays(today, -13), today)
  const byDay = new Map(rows.map((r) => [r.day, r]))

  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card relative mt-5 overflow-hidden p-4 sm:p-5">
      <div className="absolute -top-16 -left-10 h-40 w-40 rounded-full opacity-20 blur-3xl" style={{ background: from }} />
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
          <div className="mt-2 flex gap-1" aria-label="Last 14 days">
            {last14.map((d, i) => {
              const k = cellKind(d, byDay.get(d), c, joined)
              return (
                <motion.span
                  key={d}
                  title={`${dayLabel(d)}: ${CELL_STYLE[k].label || '—'}`}
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: i * 0.03 }}
                  className={cx('h-5 flex-1 rounded-[4px] sm:w-3 sm:flex-none', CELL_STYLE[k].bg, d === today && 'ring-1 ring-white/50')}
                />
              )
            })}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          <AnimatePresence mode="wait">
            {todayRec ? (
              <motion.div key="done" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cx('flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold', todayRec.status === 'present' ? 'bg-emerald-500/15 text-emerald-200' : todayRec.status === 'leave' ? 'bg-sky-500/15 text-sky-200' : 'bg-rose-500/15 text-rose-200')}>
                {todayRec.status === 'present' ? (
                  <>
                    <motion.span initial={{ rotate: -90, scale: 0 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 15 }}>
                      <Check size={18} />
                    </motion.span>
                    Present · {new Date(todayRec.marked_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                  </>
                ) : (
                  <>Today: {CELL_STYLE[todayRec.status].label}</>
                )}
              </motion.div>
            ) : (
              <motion.button key="btn" className="btn-primary" onClick={go} disabled={!canTry || phase !== 'idle'} whileTap={{ scale: 0.95 }}>
                {phase === 'locating' ? (
                  <>
                    <motion.span animate={{ scale: [1, 1.3, 1], opacity: [1, 0.5, 1] }} transition={{ duration: 1, repeat: Infinity }}><LocateFixed size={16} /></motion.span>
                    Finding your location…
                  </>
                ) : phase === 'sending' ? (
                  <><Spinner /> Checking…</>
                ) : (
                  <><MapPin size={16} /> Mark attendance</>
                )}
              </motion.button>
            )}
          </AnimatePresence>
          {!todayRec && !canTry && (
            <div className="text-center text-xs text-ink-400 sm:text-right">
              {!classToday ? 'No class today' : early ? `Opens at ${time12(c.att_start)}` : late ? `Closed at ${time12(c.att_end)}` : ''}
            </div>
          )}
          <button className="text-xs font-semibold text-ink-300 hover:text-white" onClick={() => setCal((v) => !v)}>
            <CalendarDays size={12} className="mr-1 inline" />{cal ? 'Hide calendar' : 'View calendar'}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {err && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div role="alert" className="relative mt-4 flex gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1">{err}</span>
              <button className="text-xs font-bold underline" onClick={() => setErr(null)}>OK</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {cal && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="relative overflow-hidden">
            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <MonthCalendar studentId={studentId} joined={joined} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  )
}

/* ------------------------------------------------------------ calendar */

/** One student's month. Trainers can click a day to change it. */
export function MonthCalendar({ studentId, joined, studentName, editable }: { studentId: string; joined: string; studentName?: string; editable?: boolean }) {
  const cfg = useAppConfig()
  const today = cfg.data?.today ?? pkDay()
  const [month, setMonth] = useState(monthStart(today))
  const end = monthEnd(month)
  const att = useAttendance(studentId, month, end)
  const [edit, setEdit] = useState<string | null>(null)
  const c = cfg.data
  if (!c) return null
  if (!c.att_configured) return <p className="text-sm text-ink-400">Attendance is not set up yet (Settings → Attendance location).</p>

  const rows = att.data ?? []
  const byDay = new Map(rows.map((r) => [r.day, r]))
  const stats = attendanceStats(rows, month, end, c, joined)
  const days = daysBetween(month, end)
  const lead = isoDow(month) - 1

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <button className="rounded-lg p-1.5 text-ink-300 hover:bg-white/10" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <div className="text-center">
          <div className="font-bold">{monthLabel(month)}</div>
          <div className="text-xs text-ink-400">{pctText(stats.pct)} · {stats.present} present · {stats.absent} absent{stats.leave ? ` · ${stats.leave} leave` : ''}</div>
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
            <motion.button
              key={d}
              type="button"
              disabled={!canEdit}
              onClick={() => setEdit(d)}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: i * 0.008 }}
              title={`${dayLabel(d)}: ${CELL_STYLE[k].label || '—'}${rec?.note ? ` — ${rec.note}` : ''}${rec?.distance_m != null ? ` (${rec.distance_m} m, ±${rec.accuracy_m} m)` : ''}`}
              className={cx(
                'relative grid aspect-square place-items-center rounded-lg text-xs font-semibold',
                CELL_STYLE[k].bg,
                k === 'future' || k === 'before' || k === 'off' ? 'text-ink-500' : 'text-white',
                d === today && 'ring-2 ring-white/60',
                canEdit && 'cursor-pointer hover:ring-2 hover:ring-violet-400',
              )}
            >
              {Number(d.slice(8))}
              {rec?.source === 'manual' && <span className="absolute top-0.5 right-1 text-[8px] opacity-80">✎</span>}
            </motion.button>
          )
        })}
      </div>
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

export function Legend() {
  return (
    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-400">
      {(['present', 'absent', 'missed', 'leave', 'open'] as const).map((k) => (
        <span key={k} className="flex items-center gap-1.5"><span className={cx('h-2.5 w-2.5 rounded-sm', CELL_STYLE[k].bg)} />{CELL_STYLE[k].label}</span>
      ))}
      <span>✎ changed by trainer</span>
    </div>
  )
}

/* ------------------------------------------------------------ trainer override */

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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([['present', 'Present'], ['absent', 'Absent'], ['leave', 'Leave'], [null, 'Clear']] as const).map(([v, l]) => (
          <button key={l} type="button" onClick={() => setStatus(v)} className={cx('rounded-xl border px-3 py-2 text-sm font-semibold transition', status === v ? 'border-violet-400/60 bg-violet-500/20 text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')}>
            {l}
          </button>
        ))}
      </div>
      <label className="label mt-4" htmlFor="att-note">Note (optional)</label>
      <input id="att-note" className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. GPS problem, was in class" disabled={status === null} />
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={save} disabled={set.isPending}>{set.isPending && <Spinner />} Save</button>
      </div>
    </div>
  )
}

export function isWorkday(c: Pick<AppConfig, 'att_days'>, day: string) {
  return c.att_days.includes(isoDow(day))
}
