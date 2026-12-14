import type { ReactNode } from 'react'
import type { TrackState } from '../../../lib/progress'
import type { StudentReport } from '../../../lib/types'
import { CELL_STYLE, clock, dayLabel, hoursText } from '../../../lib/attendance'
import { cx } from '../../../components/ui'

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card mb-4 p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-extrabold">{title}</h2>
        {right && <div className="print-muted text-xs text-ink-400">{right}</div>}
      </div>
      {children}
    </section>
  )
}

const muted = 'print-muted text-sm text-ink-400'
const date = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' })

export function LevelsTable({ st, placed }: { st: TrackState; placed: Set<string> }) {
  return (
    <table className="w-full text-sm">
      <thead className="print-muted text-left text-[11px] text-ink-400 uppercase">
        <tr><th className="py-1.5 pr-2">Level</th><th className="py-1.5 pr-2 text-right">Tasks</th><th className="py-1.5 pr-2 text-right">XP</th><th className="py-1.5">Status</th></tr>
      </thead>
      <tbody>
        {st.levels.map((l) => (
          <tr key={l.level.id} className={cx('border-t border-white/[0.05]', !l.unlocked && 'text-ink-400')}>
            <td className="py-1.5 pr-2"><b>{l.level.number}.</b> {l.level.title}</td>
            <td className="py-1.5 pr-2 text-right tabular-nums">{l.done} / {l.total}</td>
            <td className="py-1.5 pr-2 text-right tabular-nums">{l.xp}</td>
            <td className="py-1.5 whitespace-nowrap">
              {l.complete ? 'Complete' : l.current ? 'Current' : l.unlocked ? 'Open' : 'Locked'}
              {l.tasks.some((t) => placed.has(t.id)) && ` · ${l.tasks.filter((t) => placed.has(t.id)).length} placed`}
              {l.pending > 0 && ` · ${l.pending} in review`}{l.changes > 0 && ` · ${l.changes} to fix`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function AttendanceBlock({ rep }: { rep: StudentReport }) {
  const a = rep.attendance
  const worked = a.present + a.absent
  const t = rep.times && {
    min: rep.times.reduce((s, x) => s + (x.minutes ?? 0), 0),
    early: rep.times.filter((x) => x.early).length,
    noOut: rep.times.filter((x) => x.no_out).length,
  }
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span><b>{worked ? Math.round((a.present / worked) * 100) : '–'}{worked ? '%' : ''}</b> attended</span>
        <span>{a.present} present (incl. late)</span><span>{a.late} late</span><span>{a.absent} absent</span><span>{a.leave} on leave</span>
        {t && <><span data-testid="rep-hours"><b>{hoursText(t.min)}</b> at the center</span><span>{t.early} left early</span><span>{t.noOut} no time-out</span></>}
      </div>
      {rep.times && rep.times.length > 0 && <TimesTable times={rep.times} />}
      {rep.att_days.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5 text-xs">
          {rep.att_days.map((d) => (
            <li key={d.day} className={cx('rounded-md px-2 py-1', CELL_STYLE[d.status].bg, CELL_STYLE[d.status].text ?? 'text-ink-100')} title={d.note ?? undefined}>
              {dayLabel(d.day)} · {CELL_STYLE[d.status].label}{d.source === 'manual' ? ' (trainer)' : ''}{d.note ? ` · ${d.note}` : ''}
            </li>
          ))}
        </ul>
      )}
      {a.absent > rep.att_days.filter((d) => d.status === 'absent').length && <p className={muted}>Class days with no record count as absent.</p>}
      {rep.leaves.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-sm font-bold">Leave requests</div>
          <ul className="space-y-1 text-sm">
            {rep.leaves.map((l, i) => (
              <li key={i}>{dayLabel(l.day_from)}{l.day_to !== l.day_from && ` – ${dayLabel(l.day_to)}`}: <b>{l.status}</b> · {l.reason}{l.note && <span className={muted}> ({l.note})</span>}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

export function ReviewsList({ rep, title }: { rep: StudentReport; title: (id: string) => string }) {
  if (!rep.reviews.length) return <p className={muted}>No reviews this month.</p>
  // Plain approvals (no feedback) go on one line; anything with feedback gets its own row.
  const plain = rep.reviews.filter((r) => r.status === 'approved' && !r.feedback)
  const noted = rep.reviews.filter((r) => !(r.status === 'approved' && !r.feedback))
  return (
    <>
      {plain.length > 0 && (
        <p className="text-sm"><b>{plain.length} approved</b> <span className={muted}>without notes: {plain.map((r) => title(r.task_id)).join(' · ')}</span></p>
      )}
      <ul className="mt-1 divide-y divide-white/[0.05] text-sm">
        {noted.map((r) => (
          <li key={r.task_id} className="py-2">
            <div className="flex flex-wrap justify-between gap-2">
              <b>{title(r.task_id)}</b>
              <span className={muted}>{r.status === 'approved' ? 'Approved' : r.status === 'changes_requested' ? 'Changes requested' : r.status} · {r.by ?? 'Trainer'} · {date(r.reviewed_at)}</span>
            </div>
            {r.feedback && <p className="print-muted mt-0.5 text-ink-300">{r.feedback}</p>}
          </li>
        ))}
      </ul>
    </>
  )
}

export function OutreachGrid({ o }: { o: StudentReport['outreach'] }) {
  const cells: [string, number][] = [['Days logged', o.days], ['LinkedIn', o.linkedin], ['DMs', o.dms], ['Emails', o.emails], ['Follow-ups', o.followups],
    ['Proposals', o.proposals], ['Replies', o.replies], ['Calls', o.calls], ['Clients', o.clients]]
  return (
    <div className="grid grid-cols-3 gap-2 text-sm sm:grid-cols-5 lg:grid-cols-9">
      {cells.map(([k, v]) => <div key={k} className="rounded-lg bg-white/[0.03] p-2"><div className="print-muted text-[11px] text-ink-400">{k}</div><b className="tabular-nums">{v}</b></div>)}
    </div>
  )
}

const APPLIED = { auto: 'applied automatically', trainer: 'confirmed by trainer', overridden: 'overridden by trainer' }

export function AiNotes({ rep, title }: { rep: StudentReport; title: (id: string) => string }) {
  if (!rep.ai.length) return <p className={muted}>No AI reviews this month.</p>
  return (
    <ul className="divide-y divide-white/[0.05] text-sm">
      {rep.ai.map((a, i) => (
        <li key={i} className="py-2">
          <div className="flex flex-wrap justify-between gap-2">
            <b>{title(a.task_id)}</b>
            <span className={muted}>
              {a.decision === 'approve' ? 'Approve' : 'Changes'}{a.confidence != null && ` · ${Math.round(a.confidence * 100)}% sure`}
              {a.applied ? ` · ${APPLIED[a.applied]}` : ' · suggestion'} · {date(a.at)}
            </span>
          </div>
          {a.feedback && <p className="print-muted mt-0.5 text-ink-300">{a.feedback}</p>}
          {a.reasoning && <p className={cx(muted, 'mt-0.5 text-xs')}>Why: {a.reasoning}</p>}
          {a.flags.length > 0 && <p className="mt-0.5 text-xs text-amber-300">Flags: {a.flags.join(', ')}</p>}
        </li>
      ))}
    </ul>
  )
}

export function PlacementNote({ rep }: { rep: StudentReport }) {
  const p = rep.placements?.[0]
  if (!p) return null
  return (
    <div className="card mb-4 border-sky-400/20 bg-sky-400/5 p-3 text-sm text-sky-100" data-testid="placement-note">
      Placed at <b>Level {p.level_no}</b>{p.level_title && ` (${p.level_title})`} by {p.by ?? 'a trainer'} on {date(p.at)} {new Date(p.at).getFullYear()}.
      <span className="print-muted text-sky-200"> Tasks marked by placement were not earned in the app.{rep.placements!.length > 1 && ` ${rep.placements!.length - 1} earlier change${rep.placements!.length > 2 ? 's' : ''}.`}</span>
    </div>
  )
}

/** Daily in, out and hours for the month (present and late days). */
function TimesTable({ times }: { times: NonNullable<StudentReport['times']> }) {
  return (
    <div className="mb-3 overflow-x-auto">
      <table className="w-full min-w-[320px] text-xs tabular-nums" data-testid="rep-times">
        <thead className="print-muted text-left text-ink-400"><tr><th className="py-1 pr-2">Day</th><th className="pr-2">In</th><th className="pr-2">Out</th><th className="pr-2">Hours</th><th /></tr></thead>
        <tbody>
          {times.map((x) => (
            <tr key={x.day} className="border-t border-white/[0.05]">
              <td className="py-1 pr-2 whitespace-nowrap">{dayLabel(x.day)}</td>
              <td className="pr-2 whitespace-nowrap">{clock(x.in) || '–'}</td>
              <td className="pr-2 whitespace-nowrap">{clock(x.out) || (x.no_out ? 'No time-out' : '–')}</td>
              <td className="pr-2 whitespace-nowrap">{hoursText(x.minutes) || '–'}</td>
              <td className="whitespace-nowrap text-amber-200">{x.early ? 'Left early' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
