import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import type { Task, TrackMeta } from '../../content'
import type { LevelState } from '../../lib/progress'
import type { ProgressRow } from '../../lib/types'
import { ProgressRing } from '../ui'
import { KindChip } from './kind'
import { StripLegend, TaskStrip } from './TaskStrip'

/** The expanded "you are here" level: progress ring, per-task strip and the next task. */
export function CurrentLevelCard({ l, meta, href, rows, next, who = 'You are here' }: { l: LevelState; meta: TrackMeta; href: string; rows: Map<string, Pick<ProgressRow, 'status'>>; next?: Task; who?: string }) {
  return (
    <motion.li initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative py-2" data-testid="current-level">
      <div className="card relative overflow-hidden border-violet-400/40 p-4 shadow-[0_0_0_1px_rgba(139,92,246,0.25),0_20px_50px_-20px_rgba(139,92,246,0.5)] sm:p-5">
        <div className="shimmer pointer-events-none absolute inset-0" />
        <div className="flex items-start gap-4">
          <div className="relative z-10 shrink-0">
            <motion.span className="absolute inset-0 rounded-full" style={{ background: meta.from }} animate={{ scale: [1, 1.25, 1], opacity: [0.35, 0, 0.35] }} transition={{ duration: 2.2, repeat: Infinity }} />
            <ProgressRing pct={l.pct} size={64} stroke={6} from={meta.from} to={meta.to}>
              <div className="text-sm font-extrabold">{Math.round(l.pct * 100)}%</div>
            </ProgressRing>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-violet-500/25 text-violet-100">▶ {who}</span>
              <KindChip kind={l.level.kind} />
            </div>
            <h3 className="mt-1.5 text-lg leading-snug font-extrabold">
              <span className="text-ink-300">Level {l.level.number}:</span> {l.level.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-sm text-ink-300">{l.level.goal}</p>
          </div>
        </div>
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-ink-300">
            <span>{l.done} of {l.total} tasks done</span>
            <span>+{l.xp} / {l.xpTotal} XP</span>
          </div>
          <TaskStrip tasks={l.tasks} rows={rows} meta={meta} nextId={next?.id} />
          <div className="mt-2"><StripLegend meta={meta} /></div>
        </div>
        <Link to={href} className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-white/[0.05] px-3 py-2.5 text-sm hover:bg-white/[0.08]">
          <span className="min-w-0 truncate"><span className="text-ink-400">{next ? 'Next up: ' : 'Open level'}</span>{next && <b>{next.title}</b>}</span>
          <ArrowRight size={16} className="shrink-0" />
        </Link>
      </div>
    </motion.li>
  )
}
