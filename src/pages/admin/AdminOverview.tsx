import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { m } from 'motion/react'
import { Activity, Clock, Flame, GraduationCap, MapPin, RefreshCw, Search, TrendingUp, UserPlus } from 'lucide-react'
import { useAppConfig, useAttendance, useIsEarlyLeaver, useIsLateComer, useOverview } from '../../lib/queries'
import { addDays, attendanceStats, pctText, pkDay, schedFor, type AttStats } from '../../lib/attendance'
import { useTracks } from '../../lib/useTracks'
import { computeTrack, rankFor, timeAgo } from '../../lib/progress'
import { TRACKS, TRACK_BY_ID, type TrackId } from '../../content'
import type { OverviewRow } from '../../lib/types'
import { PageHeader } from '../../components/Layout'
import { Avatar, Empty, PageLoader, ProgressBar, StatCard, TrackBadge, cx, useDebounced } from '../../components/ui'
import { errorMessage } from '../../lib/supabase'
import { useCan } from '../../lib/perms'
import { LeaveAlert } from './attendance/LeaveAlert'
import { SignupAlert } from './users/SignupAlert'
import { LateBadge } from '../../components/LateBadge'
import { EarlyBadge } from '../../components/EarlyBadge'
import { useBatchFilter } from '../../components/BatchFilter'
import { WatchCard } from '../../components/watch/WatchCard'
import { AnnouncementsFeed } from '../../components/AnnouncementsFeed'
import { useTitle } from '../../lib/useTitle'

type Sort = 'attention' | 'progress' | 'name' | 'activity'

export default function AdminOverview() {
  useTitle('Dashboard')
  const { can } = useCan()
  const q = useOverview()
  const students = useMemo(() => (q.data ?? []).filter((r) => r.role === 'student'), [q.data])
  const { tracks, loading } = useTracks(students.map((s) => s.track_id))
  const [search, setSearch] = useState('')
  const term = useDebounced(search.trim().toLowerCase())
  const { batch, node: batchFilter } = useBatchFilter()
  const [track, setTrack] = useState<'all' | TrackId>('all')
  const [sort, setSort] = useState<Sort>('attention')
  const cfg = useAppConfig()
  const today = cfg.data?.today ?? pkDay()
  const att = useAttendance('all', addDays(today, -29), today, !!cfg.data?.att_configured, true)
  const attBy = useMemo(() => {
    const m = new Map<string, AttStats>()
    const c = cfg.data
    if (!c?.att_configured || !att.data) return m
    const rows = new Map<string, typeof att.data>()
    for (const r of att.data) rows.set(r.student_id, [...(rows.get(r.student_id) ?? []), r])
    for (const s of students) m.set(s.id, attendanceStats(rows.get(s.id) ?? [], addDays(today, -29), today, schedFor(c, s.batch), pkDay(new Date(s.created_at))))
    return m
  }, [att.data, cfg.data, students, today])
  const presentToday = (att.data ?? []).filter((r) => r.day === today && r.status === 'present').length

  const enriched = useMemo(
    () =>
      students.map((s) => {
        const t = s.track_id ? tracks.get(s.track_id) : undefined
        const st = t ? computeTrack(t, new Set(s.done_ids)) : null
        const cur = st?.levels[st.currentIndex]
        const lastActive = s.last_activity ?? s.last_seen_at
        const inactiveDays = lastActive ? (Date.now() - new Date(lastActive).getTime()) / 86400000 : 999
        return { s, st, cur, lastActive, inactiveDays, att: attBy.get(s.id) }
      }),
    [students, tracks, attBy],
  )

  const filtered = useMemo(() => {
    const list = enriched.filter(({ s }) =>
      (batch === 'all' || s.batch === batch) &&
      (track === 'all' || s.track_id === track) &&
      (!term || s.full_name.toLowerCase().includes(term) || (s.email ?? '').includes(term) || (s.username ?? '').includes(term)),
    )
    const score = (x: (typeof list)[number]) =>
      x.s.pending_count * 10 + (x.inactiveDays > 3 ? 5 : 0) + (x.att?.pct != null && x.att.pct < 0.75 ? 3 : 0) + (x.s.is_active ? 0 : -100)
    return list.sort((a, b) => {
      if (sort === 'progress') return (b.st?.pct ?? 0) - (a.st?.pct ?? 0)
      if (sort === 'name') return a.s.full_name.localeCompare(b.s.full_name)
      if (sort === 'activity') return a.inactiveDays - b.inactiveDays
      return score(b) - score(a)
    })
  }, [enriched, batch, track, term, sort])

  if (q.isLoading || loading) return <PageLoader />
  if (q.error) return <Empty icon="warning" title="Could not load the dashboard" text={errorMessage(q.error)} />

  const active = enriched.filter((e) => e.s.is_active)
  const pending = students.reduce((a, s) => a + s.pending_count, 0)
  const activeToday = active.filter((e) => e.inactiveDays < 1).length
  const avg = active.length ? active.reduce((a, e) => a + (e.st?.pct ?? 0), 0) / active.length : 0
  const touches7 = students.reduce((a, s) => a + s.touches_7d, 0)

  return (
    <div>
      <PageHeader title="Trainer dashboard" subtitle="Everyone's progress at a glance. Sorted by who needs attention first.">
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => { q.refetch(); att.refetch() }} disabled={q.isFetching} aria-label="Refresh">
            <RefreshCw size={16} className={cx(q.isFetching && 'animate-spin')} /> Refresh
          </button>
          {can('students.create') && <Link to="/admin/users?new=1" className="btn-primary"><UserPlus size={16} /> Add student</Link>}
        </div>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Students" value={active.length} icon={<GraduationCap size={14} />} accent="#8b5cf6" />
        <StatCard label="Active today" value={activeToday} icon={<Activity size={14} />} accent="#10b981" delay={0.05} />
        <StatCard label="To review" value={pending} icon={<Clock size={14} />} accent="#f59e0b" delay={0.1} />
        <StatCard label="Avg progress" value={Math.round(avg * 100)} suffix="%" icon={<TrendingUp size={14} />} accent="#22d3ee" delay={0.15} />
        <StatCard label="Outreach (7d)" value={touches7} icon={<Flame size={14} />} accent="#ec4899" delay={0.2} />
        {cfg.data?.att_configured ? (
          <Link to="/admin/attendance" className={cx('contents', !can('attendance') && 'pointer-events-none')}>
            <StatCard label="Present today" value={presentToday} suffix={` / ${active.length}`} icon={<MapPin size={14} />} accent="#14b8a6" delay={0.25} />
          </Link>
        ) : can('settings') && (
          <Link to="/admin/settings" className="card grid place-items-center p-4 text-center text-xs font-semibold text-ink-300 hover:text-white">Set up attendance →</Link>
        )}
      </div>

      <AnnouncementsFeed staff />
      {(can('review') || can('attendance')) && <WatchCard />}
      {pending > 0 && can('review') && (
        <Link to="/admin/review" className="card mt-4 flex items-center gap-3 border-amber-400/30 bg-amber-400/[0.06] p-4 transition hover:bg-amber-400/10">
          <Clock className="text-amber-300" size={20} />
          <span className="flex-1 font-semibold">{pending} submission{pending > 1 ? 's' : ''} waiting for review. Students can't unlock the next level until they're approved.</span>
          <span className="text-sm font-bold text-amber-300">Review →</span>
        </Link>
      )}

      <SignupAlert />
      <LeaveAlert />

      {/* Filters */}
      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
          <input className="input pl-9" placeholder="Search students" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          {batchFilter}
          <select className="input w-auto" value={track} onChange={(e) => setTrack(e.target.value as TrackId | 'all')} aria-label="Field">
            <option value="all">All fields</option>
            {TRACKS.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
            <option value="attention">Needs attention</option>
            <option value="progress">Most progress</option>
            <option value="activity">Recently active</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-6">
          <Empty icon="students" title={students.length ? 'No students match these filters' : 'No students yet'} text={students.length ? undefined : 'Add your first student and assign their field.'}>
            {!students.length && can('students.create') && <Link to="/admin/users?new=1" className="btn-primary"><UserPlus size={16} /> Add student</Link>}
          </Empty>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((e, i) => <StudentCard key={e.s.id} {...e} i={i} />)}
        </div>
      )}
    </div>
  )
}

function StudentCard({ s, st, cur, lastActive, inactiveDays, att, i }: { s: OverviewRow; st: ReturnType<typeof computeTrack> | null; cur: ReturnType<typeof computeTrack>['levels'][number] | undefined; lastActive: string | null; inactiveDays: number; att?: AttStats; i: number }) {
  const meta = s.track_id ? TRACK_BY_ID[s.track_id] : null
  const rank = rankFor(st?.pct ?? 0)
  const late = useIsLateComer()(s.id)
  const early = useIsEarlyLeaver()(s.id)
  return (
    <m.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.4) }} whileHover={{ y: -3 }}>
      <Link to={`/admin/students/${s.id}`} className={cx('card relative block overflow-hidden p-4 transition hover:border-white/15', !s.is_active && 'border-dashed')}>
        <div className="relative flex items-start gap-3">
          <Avatar name={s.full_name} size={44} from={meta?.from} to={meta?.to} id={s.id} v={s.avatar_version} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 truncate font-bold">{s.full_name}</span>
              {late && <LateBadge />}
              {early && <EarlyBadge />}
              {s.pending_count > 0 && <span className="chip bg-amber-400/15 text-amber-300">{s.pending_count} to review</span>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <TrackBadge id={s.track_id} />
              {s.batch && <span className="chip bg-white/5 text-ink-300 capitalize">{s.batch}</span>}
              {!s.is_active && <span className="chip bg-white/5 text-ink-400">Inactive</span>}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xl font-extrabold tabular-nums">{Math.round((st?.pct ?? 0) * 100)}%</div>
            <div className="text-[11px] text-ink-400">{rank.name}</div>
          </div>
        </div>
        <ProgressBar pct={st?.pct ?? 0} from={meta?.from} to={meta?.to} className="relative mt-4" height={6} />
        <div className="relative mt-3 truncate text-xs text-ink-300">
          {cur ? <>Level {cur.level.number}/{st?.levels.length}: <span className="font-semibold text-ink-100">{cur.level.title}</span></> : 'No field assigned'}
        </div>
        <div className="relative mt-3 flex items-center justify-between text-xs">
          <span className={cx('flex items-center gap-1.5', inactiveDays > 3 ? 'text-rose-300' : 'text-ink-400')}>
            <span className={cx('h-2 w-2 rounded-full', inactiveDays < 1 ? 'bg-emerald-400' : inactiveDays <= 3 ? 'bg-amber-400' : 'bg-rose-500')} />
            {timeAgo(lastActive)}
          </span>
          <span className="text-ink-400">
            {att && <span className={cx(att.pct != null && att.pct < 0.75 && 'text-rose-300')} title="Attendance, last 30 days">Att {pctText(att.pct)} · </span>}
            {st?.xp ?? 0} XP{s.touches_7d > 0 && <> · {s.touches_7d} outreach/wk</>}
          </span>
        </div>
      </Link>
    </m.div>
  )
}
