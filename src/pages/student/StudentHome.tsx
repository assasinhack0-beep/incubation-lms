import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, ChevronDown, Clock, Flame, ListChecks, MessageSquareWarning, Sparkles, Star } from 'lucide-react'
import { useMe } from '../../auth/AuthProvider'
import { useStudentTrack, useLevelCelebrations } from '../../lib/useStudentTrack'
import { useOutreach } from '../../lib/queries'
import { rankFor, streak, dayKey } from '../../lib/progress'
import { RoadmapPath } from '../../components/RoadmapPath'
import { AnimatedNumber, Empty, PageLoader, ProgressBar, ProgressRing, StatCard } from '../../components/ui'
import { AttendanceCard } from '../../components/attendance'
import { AnnouncementsFeed } from '../../components/AnnouncementsFeed'
import { LateComers } from '../../components/LateComers'
import { pkDay } from '../../lib/attendance'

export default function StudentHome() {
  const me = useMe()
  const s = useStudentTrack(me.id, me.track_id)
  const outreach = useOutreach(me.id)
  useLevelCelebrations(me.id, s)
  const [whyOpen, setWhyOpen] = useState(false)

  const days = useMemo(() => {
    const set = new Set<string>()
    s.rows.forEach((r) => r.source !== 'placement' && set.add(dayKey(new Date(r.updated_at)))) // placement is not activity
    outreach.data?.forEach((o) => set.add(o.day))
    return set
  }, [s.rows, outreach.data])

  if (!me.track_id) return <Empty icon="🧭" title="No field assigned yet" text="Your trainer will assign your field soon. Check back later." />
  if (s.loading || !s.state || !s.meta || !s.track) return <PageLoader />

  const { state, meta, track } = s
  const rank = rankFor(state.pct)
  const cur = state.levels[state.currentIndex]
  const st = streak(days)
  const firstName = me.full_name.split(' ')[0]
  const needsChanges = state.levels.flatMap((l) => l.tasks.filter((t) => s.rows.get(t.id)?.status === 'changes_requested').map((t) => ({ t, l })))

  return (
    <div>
      {/* Hero */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl border border-white/[0.08] p-6 sm:p-8"
        style={{ background: `linear-gradient(135deg, ${meta.from}33, ${meta.to}1a 60%, transparent), #10101c` }}
      >
        <motion.div className="absolute -top-20 -right-20 h-72 w-72 rounded-full opacity-30 blur-3xl" style={{ background: meta.to }} animate={{ scale: [1, 1.15, 1] }} transition={{ duration: 8, repeat: Infinity }} />
        <div className="relative flex flex-col gap-8 md:flex-row md:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-200">
              <span className="text-xl">{meta.emoji}</span> {meta.title}
            </div>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Hey {firstName} 👋</h1>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="chip bg-white/10 px-3 py-1 text-sm text-white">{rank.emoji} {rank.name}</span>
              {st > 0 && (
                <motion.span className="chip bg-orange-500/20 px-3 py-1 text-sm text-orange-200" animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 1.8, repeat: Infinity }}>
                  <Flame size={14} /> {st}-day streak
                </motion.span>
              )}
            </div>
            {rank.next && (
              <div className="mt-4 max-w-md">
                <div className="mb-1.5 flex justify-between text-xs text-ink-300">
                  <span>Next rank: {rank.next.emoji} {rank.next.name}</span>
                  <span>{Math.round(rank.toNext * 100)}%</span>
                </div>
                <ProgressBar pct={rank.toNext} from={meta.from} to={meta.to} />
              </div>
            )}
            {cur && !cur.complete && (
              <Link to={`/app/level/${cur.level.slug}`} className="btn-primary mt-6">
                Continue Level {cur.level.number}: {cur.level.title} <ArrowRight size={16} />
              </Link>
            )}
          </div>
          <div className="absolute top-0 right-0 md:hidden">
            <ProgressRing pct={state.pct} size={76} stroke={7} from={meta.from} to={meta.to}>
              <div className="text-base font-extrabold">{Math.round(state.pct * 100)}%</div>
            </ProgressRing>
          </div>
          <div className="hidden justify-center md:flex">
            <ProgressRing pct={state.pct} size={168} stroke={14} from={meta.from} to={meta.to}>
              <div>
                <div className="text-4xl font-extrabold"><AnimatedNumber value={Math.round(state.pct * 100)} suffix="%" /></div>
                <div className="text-xs font-semibold text-ink-300">roadmap done</div>
              </div>
            </ProgressRing>
          </div>
        </div>
      </motion.section>

      {/* Stats */}
      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="XP" value={state.xp} icon={<Star size={14} />} accent="#fbbf24" delay={0.05} />
        <StatCard label="Levels done" value={state.completedLevels} suffix={` / ${state.levels.length}`} icon={<ListChecks size={14} />} accent={meta.from} delay={0.1} />
        <StatCard label="Day streak" value={st} icon={<Flame size={14} />} accent="#f97316" delay={0.15} />
        <StatCard label="In review" value={state.pending} icon={<Clock size={14} />} accent="#22d3ee" delay={0.2} />
      </div>

      <AttendanceCard studentId={me.id} joined={pkDay(new Date(me.created_at))} from={meta.from} to={meta.to} />
      <AnnouncementsFeed userId={me.id} />
      <LateComers meId={me.id} />

      {/* Needs changes */}
      {needsChanges.length > 0 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card mt-5 border-rose-400/30 bg-rose-500/[0.07] p-4">
          <div className="flex items-center gap-2 font-bold text-rose-200"><MessageSquareWarning size={18} /> Your trainer asked for changes</div>
          <ul className="mt-2 flex flex-col gap-1.5">
            {needsChanges.map(({ t, l }) => (
              <li key={t.id}>
                <Link to={`/app/level/${l.level.slug}`} className="text-sm text-rose-100 hover:underline">
                  Level {l.level.number} · {t.title} →
                </Link>
              </li>
            ))}
          </ul>
        </motion.div>
      )}

      {/* Why this roadmap */}
      <div className="card mt-5 overflow-hidden">
        <button className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setWhyOpen((v) => !v)} aria-expanded={whyOpen}>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/15 text-violet-300"><Sparkles size={18} /></span>
          <span className="flex-1">
            <span className="block font-bold">Why this roadmap is built for the AI era</span>
            <span className="text-xs text-ink-400">What changed in {meta.title.toLowerCase()} and how we adapted the plan</span>
          </span>
          <motion.span animate={{ rotate: whyOpen ? 180 : 0 }}><ChevronDown size={18} /></motion.span>
        </button>
        <AnimatePresence initial={false}>
          {whyOpen && (
            <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden px-4">
              {track.aiShift.map((x, i) => (
                <li key={i} className="flex gap-3 border-t border-white/[0.05] py-3 text-sm text-ink-200">
                  <span className="mt-0.5 font-bold" style={{ color: meta.to }}>{i + 1}.</span> {x}
                </li>
              ))}
              <li className="border-t border-white/[0.05] py-3 text-sm text-ink-300">
                <span className="font-semibold text-ink-100">Roles you can apply for: </span>{track.roles.join(' · ')}
              </li>
            </motion.ul>
          )}
        </AnimatePresence>
      </div>

      {/* Roadmap */}
      <h2 className="mt-10 mb-4 text-xl font-extrabold">Your roadmap</h2>
      <RoadmapPath state={state} meta={meta} hrefFor={(l) => `/app/level/${l.level.slug}`} />
    </div>
  )
}
