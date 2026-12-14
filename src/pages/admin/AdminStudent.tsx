import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Camera, Clock, FileBarChart, KeyRound, Lock, MapPin, MapPinned, PauseCircle, Pencil } from 'lucide-react'
import { PlacementModal } from '../../components/placement/PlacementModal'
import { useAppConfig, useAttendance, useOverview, useProfile } from '../../lib/queries'
import { addDays, attendanceStats, pctText, pkDay, schedFor } from '../../lib/attendance'
import { MonthCalendar } from '../../components/attendance'
import { useStudentTrack } from '../../lib/useStudentTrack'
import { rankFor, timeAgo } from '../../lib/progress'
import { RoadmapPath } from '../../components/RoadmapPath'
import { LevelHeader, TaskList } from '../../components/level'
import { OutreachPanel } from '../../components/OutreachPanel'
import { Avatar, Empty, PageLoader, ProgressRing, TrackBadge, cx } from '../../components/ui'
import { Segment } from '../../components/Segment'
import { EditUserModal } from './users/EditUserModal'
import { useCan } from '../../lib/perms'
import { LateBadge } from '../../components/LateBadge'
import { useIsEarlyLeaver, useIsLateComer } from '../../lib/queries'
import { EarlyBadge } from '../../components/EarlyBadge'
import { AvatarEditor } from '../../components/AvatarEditor'
import { ResetPasswordModal } from './users/ResetPasswordModal'
import type { Profile } from '../../lib/types'
import { levelTitle, useTitle } from '../../lib/useTitle'
import { throwIfFailed } from '../../lib/errors'
import { useTimingOf } from '../../lib/queries/timing'
import { TimingBadge } from '../../components/timing/TimingBadge'
import { TimingModal } from '../../components/timing/TimingModal'

export default function AdminStudent() {
  const { id, slug } = useParams()
  const overview = useOverview()
  const fromOverview = overview.data?.find((r) => r.id === id)
  const direct = useProfile(fromOverview ? undefined : id)
  const profile: Profile | undefined = fromOverview ?? direct.data
  const s = useStudentTrack(id, profile?.track_id)
  throwIfFailed(direct.error, !!profile)
  throwIfFailed(s.error)
  const [tab, setTab] = useState<'roadmap' | 'outreach' | 'attendance'>('roadmap')
  const cfg = useAppConfig()
  const today = cfg.data?.today ?? pkDay()
  const att = useAttendance(id, addDays(today, -29), today, !!cfg.data?.att_configured)
  const [edit, setEdit] = useState(false)
  const { can } = useCan()
  const isLate = useIsLateComer()
  const isEarly = useIsEarlyLeaver()
  const [reset, setReset] = useState(false)
  const [photo, setPhoto] = useState(false)
  const [place, setPlace] = useState(false)
  const [timing, setTiming] = useState(false)
  const timingOf = useTimingOf()
  const lv = slug ? s.state?.levels.find((x) => x.level.slug === slug)?.level : undefined
  useTitle(profile ? (lv ? `${profile.full_name} · ${levelTitle(lv)}` : profile.full_name) : null)

  if (!profile && (overview.isLoading || direct.isLoading)) return <PageLoader />
  if (!profile) return <Empty icon="search" title="Student not found" />
  if (!profile.track_id) {
    return (
      <div>
        <Back />
        <Empty icon="compass" title={`${profile.full_name} has no field assigned`}>
          {can('students.edit') && <button className="btn-primary" onClick={() => setEdit(true)}><Pencil size={16} /> Assign field</button>}
        </Empty>
        <EditUserModal user={edit ? profile : null} onClose={() => setEdit(false)} />
      </div>
    )
  }
  if (s.loading || !s.state || !s.meta) return <PageLoader />

  // Level detail
  if (slug) {
    const idx = s.state.levels.findIndex((l) => l.level.slug === slug)
    const l = s.state.levels[idx]
    if (!l) return <Navigate to={`/admin/students/${id}`} replace />
    const prev = s.state.levels[idx - 1]
    const next = s.state.levels[idx + 1]
    return (
      <div>
        <Link to={`/admin/students/${id}`} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-300 hover:text-white">
          <ArrowLeft size={16} /> {profile.full_name}
        </Link>
        {!l.unlocked && <div className="card mb-4 border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200"><Lock size={14} className="mr-1 inline" /> This level is still locked for the student.</div>}
        <LevelHeader l={l} meta={s.meta} />
        <TaskList l={l} rows={s.rows} mode={{ kind: 'admin', studentId: profile.id }} meta={s.meta} />
        <div className="mt-8 flex justify-between">
          {prev ? <Link className="btn-ghost" to={`/admin/students/${id}/level/${prev.level.slug}`}><ArrowLeft size={16} /> Level {prev.level.number}</Link> : <span />}
          {next && <Link className="btn-ghost" to={`/admin/students/${id}/level/${next.level.slug}`}>Level {next.level.number} <ArrowRight size={16} /></Link>}
        </div>
      </div>
    )
  }

  const rank = rankFor(s.state.pct)
  const cur = s.state.levels[s.state.currentIndex]
  const joined = pkDay(new Date(profile.created_at))
  const sched = profile.batch ? cfg.data?.schedules?.[profile.batch] : undefined
  const att30 = cfg.data?.att_configured && att.data ? attendanceStats(att.data, addDays(today, -29), today, schedFor(cfg.data, profile.batch), joined) : null
  return (
    <div>
      <Back />
      {!profile.is_active && (
        <div className="card mb-4 flex flex-wrap items-center gap-3 border-rose-400/30 bg-rose-500/[0.07] p-3 text-sm text-rose-100">
          <span className="flex flex-1 items-center gap-2"><PauseCircle size={15} className="shrink-0" />This account is paused. {profile.full_name.split(' ')[0]} can log in but sees an "Account paused" screen and cannot save progress.</span>
          {can('students.edit') && <button className="btn-ghost py-1.5" onClick={() => setEdit(true)}>Reactivate</button>}
        </div>
      )}
      <div className="card relative overflow-hidden p-5 sm:p-6">
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
          {can('students.edit') ? (
            <button type="button" className="relative shrink-0 self-start rounded-full" onClick={() => setPhoto(true)} aria-label="Change photo" title="Change photo">
              <Avatar name={profile.full_name} size={64} from={s.meta.from} to={s.meta.to} id={profile.id} v={profile.avatar_version} />
              <span className="absolute -right-1 -bottom-1 grid h-6 w-6 place-items-center rounded-full border border-white/15 bg-ink-800 text-ink-200"><Camera size={12} /></span>
            </button>
          ) : <Avatar name={profile.full_name} size={64} from={s.meta.from} to={s.meta.to} id={profile.id} v={profile.avatar_version} />}
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold">{profile.full_name}</h1>
            <div className="text-sm text-ink-300"><span className="font-mono">{profile.username}</span>{profile.email && ` · ${profile.email}`}</div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <TrackBadge id={profile.track_id} />
              {isLate(profile.id) && <LateBadge />}
              {isEarly(profile.id) && <EarlyBadge />}
              {timingOf(profile.id) && <TimingBadge t={timingOf(profile.id)!} today={today} full />}
              {profile.batch && <span className="chip bg-white/5 text-ink-300 capitalize">{profile.batch} batch</span>}
              {!profile.is_active && <span className="chip bg-rose-500/15 text-rose-300"><PauseCircle size={12} /> Inactive</span>}
              <span className="chip bg-white/5 text-ink-300">{rank.name}</span>
              <span className="chip bg-white/5 text-ink-300">Last seen {timeAgo(profile.last_seen_at)}</span>
              {att30 && (
                <button onClick={() => setTab('attendance')} className={cx('chip', att30.pct != null && att30.pct < 0.75 ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-300')} title="Attendance, last 30 days">
                  <MapPin size={11} /> {pctText(att30.pct)} attendance (30d)
                </button>
              )}
            </div>
            <div className="mt-2 text-sm text-ink-300">Now on <b className="text-ink-100">Level {cur.level.number}: {cur.level.title}</b> · {s.state.xp} XP · {s.state.pending} in review</div>
          </div>
          <ProgressRing pct={s.state.pct} size={96} stroke={9} from={s.meta.from} to={s.meta.to}>
            <span className="text-lg font-extrabold">{Math.round(s.state.pct * 100)}%</span>
          </ProgressRing>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2">
          {can('students.edit') && <button className="btn-ghost" onClick={() => setEdit(true)}><Pencil size={15} /> Edit</button>}
          {can('passwords.reset') && <button className="btn-ghost" onClick={() => setReset(true)}><KeyRound size={15} /> Reset password</button>}
          {can('progress.adjust') && <button className="btn-ghost" onClick={() => setPlace(true)}><MapPinned size={15} /> Set current level</button>}
          {can('attendance') && sched && <button className="btn-ghost" onClick={() => setTiming(true)}><Clock size={15} /> Class timing</button>}
          <Link className="btn-ghost" to={`/admin/reports/${profile.id}`}><FileBarChart size={15} /> Report</Link>
        </div>
      </div>

      <div className="mt-6 mb-4">
        <Segment value={tab} onChange={setTab} options={[['roadmap', 'Roadmap'], ['outreach', 'Outreach'], ['attendance', 'Attendance']]} />
      </div>
      {tab === 'roadmap' ? (
        <RoadmapPath state={s.state} meta={s.meta} rows={s.rows} viewAll hrefFor={(l) => `/admin/students/${id}/level/${l.level.slug}`} />
      ) : tab === 'attendance' ? (
        <div className="card max-w-md p-4 sm:p-5">
          <MonthCalendar studentId={profile.id} batch={profile.batch} joined={joined} studentName={profile.full_name} editable={can('attendance')} />
          <p className="mt-3 text-xs text-ink-400">Tap a day to mark present, absent or leave, with a note.</p>
        </div>
      ) : (
        <OutreachPanel studentId={profile.id} editable={false} />
      )}
      <EditUserModal user={edit ? profile : null} onClose={() => setEdit(false)} />
      <ResetPasswordModal user={reset ? profile : null} onClose={() => setReset(false)} />
      {place && s.track && <PlacementModal student={profile} track={s.track} state={s.state} rows={s.rows} open onClose={() => setPlace(false)} />}
      {timing && sched && <TimingModal open student={profile} sched={sched} current={timingOf(profile.id)} onClose={() => setTiming(false)} />}
      <AvatarEditor userId={profile.id} name={profile.full_name} version={profile.avatar_version} open={photo} onClose={() => setPhoto(false)} />
    </div>
  )
}

function Back() {
  return (
    <Link to="/admin" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-300 hover:text-white">
      <ArrowLeft size={16} /> All students
    </Link>
  )
}
