import { Sparkles } from 'lucide-react'
import type { TrackMeta } from '../../content'
import type { LevelState } from '../../lib/progress'
import { KindChip } from '../RoadmapPath'
import { ProgressRing } from '../ui'

export function LevelHeader({ l, meta }: { l: LevelState; meta: TrackMeta }) {
  return (
    <div className="card relative overflow-hidden p-5 sm:p-7">
      <div className="absolute -top-24 -right-16 h-64 w-64 rounded-full opacity-25 blur-3xl" style={{ background: meta.from }} />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
        <ProgressRing pct={l.pct} size={104} stroke={9} from={meta.from} to={meta.to}>
          <div>
            <div className="text-xl font-extrabold">{Math.round(l.pct * 100)}%</div>
            <div className="text-[10px] font-semibold text-ink-400 uppercase">{l.done}/{l.total} tasks</div>
          </div>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold tracking-wider text-ink-400 uppercase">Level {l.level.number}</span>
            <KindChip kind={l.level.kind} />
            <span className="chip bg-white/5 text-ink-300">⏱ {l.level.duration}</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{l.level.title}</h1>
          <p className="mt-2 text-ink-200">{l.level.goal}</p>
        </div>
      </div>
      <div className="relative mt-5 flex gap-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.08] p-4">
        <Sparkles size={18} className="mt-0.5 shrink-0 text-violet-300" />
        <div>
          <div className="text-xs font-bold tracking-wide text-violet-200 uppercase">How AI changes this level</div>
          <p className="mt-1 text-sm text-ink-200">{l.level.aiAngle}</p>
        </div>
      </div>
    </div>
  )
}
