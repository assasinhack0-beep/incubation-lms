import { Link } from 'react-router-dom'
import { pctText } from '../../../lib/attendance'
import { Avatar, TrackBadge, cx } from '../../../components/ui'
import type { SummaryLine } from './summaryLines'
import { useTimingOf } from '../../../lib/queries/timing'
import { TimingBadge } from '../../../components/timing/TimingBadge'
import { pkDay } from '../../../lib/attendance'
import { MapPin } from 'lucide-react'

const th = 'p-2.5 font-semibold'

export function SummaryTable({ lines, m }: { lines: SummaryLine[]; m: string }) {
  const timingOf = useTimingOf()
  const today = pkDay()
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="print-muted text-left text-[11px] text-ink-400 uppercase">
          <tr className="border-b border-white/[0.06]">
            <th className={cx(th, 'pl-4')}>Student</th><th className={th}>Field</th><th className={th}>Level</th>
            <th className={cx(th, 'text-right')}>Progress</th><th className={cx(th, 'text-right')}>XP</th>
            <th className={cx(th, 'text-right')} title="Tasks finished this month">Done</th>
            <th className={th} title="Reviews this month: approved · sent back">Reviews</th>
            <th className={th} title="Attendance: % · late · absent · leave">Attendance</th>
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
                {r && <span className="print-muted text-xs text-ink-400"> · {r.att_late} late · {r.att_absent} absent{r.att_leave ? ` · ${r.att_leave} leave` : ''}</span>}
              </td>
              <td className="p-2.5 whitespace-nowrap tabular-nums">{r ? `${r.touches} · ${r.replies} · ${r.clients}` : '–'}</td>
              <td className="p-2.5 pr-4 whitespace-nowrap tabular-nums">{r && r.ai_approve + r.ai_changes ? `${r.ai_approve} ok · ${r.ai_changes} back` : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
