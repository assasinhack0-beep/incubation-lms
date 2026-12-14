import { useMemo } from 'react'
import { useTimingOf } from '../../../lib/queries/timing'
import { TimingBadge } from '../../../components/timing/TimingBadge'
import { rangeText, timingText } from '../../../lib/timing'
import { errorMessage } from '../../../lib/errors'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { TRACK_BY_ID } from '../../../content'
import { REPORTS_MISSING, useOverview, useProfile, useStudentReport } from '../../../lib/queries'
import { useStudentTrack } from '../../../lib/useStudentTrack'
import { rankFor } from '../../../lib/progress'
import { downloadCsv } from '../../../lib/csv'
import { clock, pkDay } from '../../../lib/attendance'
import type { Profile, StudentReport as Rep, StudentTiming } from '../../../lib/types'
import { Avatar, Empty, PageLoader } from '../../../components/ui'
import { Kpi, MissingSql, ReportBar, useReportMonth } from '../../../components/reports/ReportBar'
import { AiNotes, AttendanceBlock, LevelsTable, OutreachGrid, PlacementNote, ReviewsList, Section } from './StudentSections'
import { useTitle } from '../../../lib/useTitle'

/** One student's report for a month: profile, progress by level, attendance, reviews, outreach, AI notes. */
export default function StudentReport() {
  const { id } = useParams()
  const r = useReportMonth()
  const overview = useOverview()
  const fromOverview = overview.data?.find((p) => p.id === id)
  const direct = useProfile(fromOverview ? undefined : id)
  const profile: Profile | undefined = fromOverview ?? direct.data
  const s = useStudentTrack(id, profile?.track_id)
  const rep = useStudentReport(id, r.from, r.to)
  const titles = useMemo(() => new Map(s.track?.levels.flatMap((l) => l.tasks.map((t) => [t.id, t.title] as const)) ?? []), [s.track])
  const title = (tid: string) => titles.get(tid) ?? tid
  useTitle(profile ? `Report: ${profile.full_name}` : null)
  const timingOf = useTimingOf()
  const placed = useMemo(() => new Set([...s.rows.values()].filter((x) => x.source === 'placement').map((x) => x.task_id)), [s.rows])

  if (!profile && (overview.isLoading || direct.isLoading)) return <PageLoader />
  if (!profile) return <Empty icon="search" title="Student not found" />
  if (s.loading || rep.isLoading) return <PageLoader />
  const st = s.state
  const file = `report-${profile.full_name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${r.month.slice(0, 7)}`
  const a = rep.data?.attendance
  const worked = a ? a.present + a.absent : 0

  return (
    <div className="report">
      <Link to={`/admin/reports?m=${r.month.slice(0, 7)}`} className="no-print mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-300 hover:text-white">
        <ArrowLeft size={16} /> All students
      </Link>
      <ReportBar r={r} pdfTitle={file} onCsv={rep.data && st ? () => downloadCsv(`${file}.csv`, studentCsv(profile, r.label, st.xp, st.pct, rep.data!, title, timingOf(profile.id))) : undefined} />
      <div className="card mb-4 flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <Avatar name={profile.full_name} size={56} id={profile.id} v={profile.avatar_version} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold">{profile.full_name}</h1>
          <div className="print-muted text-sm text-ink-300">
            {[profile.username, profile.email].filter(Boolean).join(' · ')} · {profile.track_id ? TRACK_BY_ID[profile.track_id].title : 'No field'} · {profile.batch === 'boys' ? 'Boys' : profile.batch === 'girls' ? 'Girls' : 'No batch'} batch
            {!profile.is_active && ' · paused'}
          </div>
          {timingOf(profile.id) && <div className="mt-1"><TimingBadge t={timingOf(profile.id)!} today={pkDay()} full /></div>}
          <div className="print-muted text-xs text-ink-400">Joined {pkDay(new Date(profile.created_at))} · Report for {r.label} · Made {pkDay()}</div>
        </div>
        {st && <div className="text-right"><div className="text-xs font-bold tracking-wide uppercase">Rank</div><div className="font-display text-xl font-semibold">{rankFor(st.pct).name}</div></div>}
      </div>

      {rep.error?.message === REPORTS_MISSING ? <MissingSql /> : rep.error ? (
        <div className="card p-4 text-sm text-rose-300">Could not load the report. {errorMessage(rep.error)}</div>
      ) : rep.data && (
        <>
          <PlacementNote rep={rep.data} />
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label="Progress" value={st ? `${Math.round(st.pct * 100)}%` : '–'} sub={st && `${st.done} / ${st.total} tasks`} />
            <Kpi label="XP" value={st?.xp ?? '–'} sub={st && `${st.completedLevels} of ${st.levels.length} levels done`} />
            <Kpi label="Attendance" value={worked ? `${Math.round((a!.present / worked) * 100)}%` : '–'} sub={a && `${a.late} late · ${a.leave} leave`} />
            <Kpi label="Outreach" value={rep.data.outreach.replies} sub={`replies · ${rep.data.outreach.clients} clients`} />
          </div>
          {st && <Section title="Progress by level" right="all-time"><LevelsTable st={st} placed={placed} /></Section>}
          <Section title="Attendance" right={r.label}><AttendanceBlock rep={rep.data} /></Section>
          <Section title="Reviews" right={r.label}><ReviewsList rep={rep.data} title={title} /></Section>
          <Section title="Outreach" right={r.label}><OutreachGrid o={rep.data.outreach} /></Section>
          <Section title="AI notes" right={r.label}><AiNotes rep={rep.data} title={title} /></Section>
        </>
      )}
    </div>
  )
}

function studentCsv(p: Profile, month: string, xp: number, pct: number, rep: Rep, title: (id: string) => string, t?: StudentTiming): unknown[][] {
  const a = rep.attendance, o = rep.outreach
  return [
    ['Student', p.full_name], ['Username', p.username ?? ''], ['Email', p.email ?? ''], ['Field', p.track_id ? TRACK_BY_ID[p.track_id].title : ''], ['Batch', p.batch ?? ''],
    ['Custom timing', t ? `${timingText(t.days)}${rangeText(t) ? `, ${rangeText(t)}` : ''} (${t.reason})` : ''],
    ['Month', month], ['Placed at level', rep.placements?.[0] ? `${rep.placements[0].level_no} by ${rep.placements[0].by ?? 'trainer'} on ${rep.placements[0].at.slice(0, 10)}` : ''], ['Progress %', Math.round(pct * 100)], ['XP', xp],
    ['Present (incl. late)', a.present], ['Late', a.late], ['Absent', a.absent], ['Leave', a.leave],
    ['Outreach days', o.days], ['LinkedIn', o.linkedin], ['DMs', o.dms], ['Emails', o.emails], ['Follow-ups', o.followups],
    ['Proposals', o.proposals], ['Replies', o.replies], ['Calls', o.calls], ['Clients', o.clients],
    [],
    ['Reviews', 'Result', 'By', 'Date', 'Feedback'],
    ...rep.reviews.map((r) => [title(r.task_id), r.status, r.by ?? 'Trainer', r.reviewed_at.slice(0, 10), r.feedback ?? '']),
    [],
    ['Attendance day', 'Status', 'Source', 'Note'],
    ...rep.att_days.map((d) => [d.day, d.status, d.source, d.note ?? '']),
    ...(rep.times ? [[], ['Day', 'In', 'Out', 'Hours', 'Left early', 'No time-out'],
      ...rep.times.map((x) => [x.day, clock(x.in), clock(x.out), x.minutes != null ? +(x.minutes / 60).toFixed(2) : '', x.early ? 'yes' : '', x.no_out ? 'yes' : '']),
      ['Total hours', +(rep.times.reduce((s, x) => s + (x.minutes ?? 0), 0) / 60).toFixed(2)]] : []),
    [],
    ['AI review', 'Decision', 'Confidence', 'Applied', 'Feedback', 'Reasoning'],
    ...rep.ai.map((x) => [title(x.task_id), x.decision, x.confidence ?? '', x.applied ?? 'suggestion', x.feedback ?? '', x.reasoning ?? '']),
  ]
}
