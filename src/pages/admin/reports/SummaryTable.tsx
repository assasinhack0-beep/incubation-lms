import { Link } from 'react-router-dom'
import { pctText } from '../../../lib/attendance'
import { Avatar, TrackBadge, cx } from '../../../components/ui'
import { outText, type SummaryLine } from './summaryLines'
import { useTimingOf } from '../../../lib/queries/timing'
import { TimingBadge } from '../../../components/timing/TimingBadge'
import { pkDay } from '../../../lib/attendance'
import { MapPin } from 'lucide-react'

const th = 'p-2.5 font-semibold'

export function SummaryTable({ lines, m }: { lines: SummaryLine[]; m: string }) {
  const timingOf = useTimingOf()
  const today = pkDay()
  return (
    <>
    <div className="card hidden overflow-x-auto md:block print:block">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="print-muted text-left text-[11px] text-ink-400 uppercase">
          <tr className="border-b border-white/[0.06]">
            <th className={cx(th, 'pl-4')}>Student</th><th className={th}>Field</th><th className={th}>Level</th>
            <th className={cx(th, 'text-right')}>Progress</th><th className={cx(th, 'text-right')}>XP</th>
            <th className={cx(th, 'text-right')} title="Tasks finished this month">Done</th>
            <th className={th} title="Reviews this month: approved · sent back">Reviews</th>
            <th className={th} title="Attendance: % · late · absent · leave · hours at the center · left early · no time-out">Attendance</th>
            <th className={th} title="Outreach touches · replies · clients">Outreach</th>
            <th className={cx(th, 'pr-4')} title="AI decisions: approved · sent back">AI</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ p, st, r, attPct }) => (
            <tr key={p.id} className="border-b border-white/[0.04] last:border-0">
              <td className="p-2.5 pl-4">
                <Link to={`/admin/reports/${p.id}?m=${m}`} className="flex items-center gap-2.5 font-semibold hover:text-violet-300">
                  <span className="no-print"><Avatar name={p.full_name} size={28} id={p.id} v={p.avatar_version} /></span>
                  <span className="min-w-0">
                    <span className="block truncate">{p.full_name}</span>
                    <span className="print-muted block text-xs font-normal text-ink-400">{p.batch === 'boys' ? 'Boys' : p.batch === 'girls' ? 'Girls' : 'No batch'}{!p.is_active && ' · paused'}</span>
                    {timingOf(p.id) && <TimingBadge t={timingOf(p.id)!} today={today} className="mt-0.5" />}
                  </span>
                </Link>
              </td>
              <td className="p-2.5"><TrackBadge id={p.track_id} /></td>
              <td className="p-2.5 whitespace-nowrap">{st ? `${st.levels[st.currentIndex].level.number} / ${st.levels.length}` : '–'}{r?.placed_level != null && <span title={`Placed at Level ${r.placed_level} by a trainer`} className="ml-1 inline-flex align-[-1px] text-sky-300"><MapPin size={11} aria-label="Placed by a trainer" /></span>}</td>
              <td className="p-2.5 text-right tabular-nums">{st ? `${Math.round(st.pct * 100)}%` : '–'}</td>
              <td className="p-2.5 text-right tabular-nums">{st?.xp ?? '–'}</td>
              <td className="p-2.5 text-right tabular-nums">{r?.tasks_done ?? '–'}</td>
              <td className="p-2.5 whitespace-nowrap tabular-nums">{r ? `${r.reviews_ok} ok · ${r.reviews_changes} back` : '–'}</td>
              <td className="p-2.5 whitespace-nowrap tabular-nums">
                <b className={cx(attPct != null && attPct < 0.75 && 'text-rose-300')}>{pctText(attPct)}</b>
                {r && <span className="print-muted text-xs text-ink-400"> · {r.att_late} late · {r.att_absent} absent{r.att_leave ? ` · ${r.att_leave} leave` : ''}{outText(r)}</span>}
              </td>
              <td className="p-2.5 whitespace-nowrap tabular-nums">{r ? `${r.touches} · ${r.replies} · ${r.clients}` : '–'}</td>
              <td className="p-2.5 pr-4 whitespace-nowrap tabular-nums">{r && r.ai_approve + r.ai_changes ? `${r.ai_approve} ok · ${r.ai_changes} back` : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {/* Phones: one card per student with every figure labelled (the table header tooltips need hover). */}
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 md:hidden print:hidden" data-testid="report-cards">
      {lines.map(({ p, st, r, attPct }) => (
        <li key={p.id} className="card min-w-0 p-3">
          <Link to={`/admin/reports/${p.id}?m=${m}`} className="flex items-center gap-2.5 font-semibold">
            <Avatar name={p.full_name} size={32} id={p.id} v={p.avatar_version} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{p.full_name}</span>
              <span className="block text-xs font-normal text-ink-400">{p.batch === 'boys' ? 'Boys' : p.batch === 'girls' ? 'Girls' : 'No batch'}{!p.is_active && ' · paused'}</span>
            </span>
            <TrackBadge id={p.track_id} />
          </Link>
          {timingOf(p.id) && <TimingBadge t={timingOf(p.id)!} today={today} className="mt-1.5" />}
          <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <Fig k="Level" v={st ? `${st.levels[st.currentIndex].level.number} / ${st.levels.length}${r?.placed_level != null ? ' (placed)' : ''}` : '–'} />
            <Fig k="Progress · XP" v={st ? `${Math.round(st.pct * 100)}% · ${st.xp}` : '–'} />
            <Fig k="Tasks done" v={r?.tasks_done ?? '–'} />
            <Fig k="Reviews" v={r ? `${r.reviews_ok} ok · ${r.reviews_changes} back` : '–'} />
            <Fig k="Attendance" v={<><b className={cx(attPct != null && attPct < 0.75 && 'text-rose-300')}>{pctText(attPct)}</b>{r && ` · ${r.att_late} late · ${r.att_absent} absent${r.att_leave ? ` · ${r.att_leave} leave` : ''}${outText(r)}`}</>} />
            <Fig k="Outreach (touches · replies · clients)" v={r ? `${r.touches} · ${r.replies} · ${r.clients}` : '–'} />
            <Fig k="AI decisions" v={r && r.ai_approve + r.ai_changes ? `${r.ai_approve} ok · ${r.ai_changes} back` : '–'} />
          </dl>
        </li>
      ))}
    </ul>
    </>
  )
}

function Fig({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-ink-400">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>
}
