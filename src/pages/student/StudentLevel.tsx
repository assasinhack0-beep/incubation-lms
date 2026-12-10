import { Link, Navigate, useParams } from 'react-router-dom'
import { useScrollToTask } from '../../lib/useScrollToTask'
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react'
import { useMe } from '../../auth/AuthProvider'
import { useStudentTrack, useLevelCelebrations } from '../../lib/useStudentTrack'
import { LevelHeader, TaskList } from '../../components/level'
import { PageLoader } from '../../components/ui'
import { levelTitle, useTitle } from '../../lib/useTitle'
import { throwIfFailed } from '../../lib/errors'
import NotFound from '../../components/NotFound'

export default function StudentLevel() {
  const { slug } = useParams()
  const me = useMe()
  const s = useStudentTrack(me.id, me.track_id)
  throwIfFailed(s.error)
  useLevelCelebrations(me.id, s)
  useScrollToTask(!s.loading)
  const lv = s.state?.levels.find((x) => x.level.slug === slug)?.level
  useTitle(lv ? levelTitle(lv) : null)

  if (s.loading || !s.state || !s.meta) return <PageLoader />
  const idx = s.state.levels.findIndex((l) => l.level.slug === slug)
  const l = s.state.levels[idx]
  if (!l) return <NotFound home="/app" />
  if (!l.unlocked) return <Navigate to="/app" replace />
  const prev = s.state.levels[idx - 1]
  const next = s.state.levels[idx + 1]

  return (
    <div>
      <Link to="/app" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-300 hover:text-white">
        <ArrowLeft size={16} /> Roadmap
      </Link>
      <LevelHeader l={l} meta={s.meta} />
      <TaskList l={l} rows={s.rows} mode={{ kind: 'student', studentId: me.id }} meta={s.meta} />
      <div className="mt-8 flex justify-between gap-3">
        {prev ? (
          <Link to={`/app/level/${prev.level.slug}`} className="btn-ghost"><ArrowLeft size={16} /> Level {prev.level.number}</Link>
        ) : <span />}
        {next && (next.unlocked ? (
          <Link to={`/app/level/${next.level.slug}`} className="btn-primary">Level {next.level.number}: {next.level.title} <ArrowRight size={16} /></Link>
        ) : (
          <span className="btn-ghost cursor-not-allowed opacity-70"><Lock size={15} /> {l.total - l.done} {l.total - l.done === 1 ? 'task' : 'tasks'} left to unlock Level {next.level.number}</span>
        ))}
      </div>
    </div>
  )
}
