import { Link } from 'react-router-dom'
import { m } from 'motion/react'
import { Lock } from 'lucide-react'
import { useMe } from '../../auth/AuthProvider'
import { useStudentTrack } from '../../lib/useStudentTrack'
import { OutreachPanel } from '../../components/OutreachPanel'
import { PageHeader } from '../../components/Layout'
import { PageLoader, ProgressBar } from '../../components/ui'
import { useTitle } from '../../lib/useTitle'
import { throwIfFailed } from '../../lib/errors'

export default function StudentOutreach() {
  useTitle('Outreach')
  const me = useMe()
  const s = useStudentTrack(me.id, me.track_id)
  throwIfFailed(s.error)
  if (s.loading || !s.state || !s.meta) return <PageLoader />

  const lvl = s.state.levels.find((l) => l.level.kind === 'outreach')
  if (!lvl?.unlocked) {
    const before = s.state.levels.filter((l) => l.level.number < (lvl?.level.number ?? Infinity))
    const done = before.filter((l) => l.complete).length
    return (
      <m.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="card mx-auto mt-6 max-w-lg p-8 text-center">
        <m.div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-white/5" animate={{ rotate: [0, -6, 6, 0] }} transition={{ duration: 2.4, repeat: Infinity }}>
          <Lock size={36} className="text-ink-300" />
        </m.div>
        <h1 className="mt-5 text-2xl font-extrabold">Outreach Engine is locked</h1>
        <p className="mt-2 text-sm text-ink-300">
          The 100-touches-a-day client hunting system unlocks when you reach <b>Level {lvl?.level.number}: {lvl?.level.title}</b>.
          First you need skills and proof to show clients.
        </p>
        <div className="mt-6 text-left">
          <div className="mb-1.5 flex justify-between text-xs text-ink-300"><span>Levels completed before Outreach</span><span>{done}/{before.length}</span></div>
          <ProgressBar pct={before.length ? done / before.length : 0} from={s.meta.from} to={s.meta.to} />
        </div>
        <Link to="/app" className="btn-primary mt-6">Back to my roadmap</Link>
      </m.div>
    )
  }

  return (
    <div>
      <PageHeader title="Outreach Engine" subtitle="100 personal touches a day, spread across channels so no account gets restricted. Log it daily; your trainer sees your consistency.">
        <Link to={`/app/level/${lvl.level.slug}`} className="btn-ghost">Read the playbook</Link>
      </PageHeader>
      <OutreachPanel studentId={me.id} editable />
    </div>
  )
}
