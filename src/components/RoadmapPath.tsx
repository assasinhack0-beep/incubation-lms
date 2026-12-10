import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { TrackMeta } from '../content'
import type { LevelState, TrackState } from '../lib/progress'
import type { ProgressRow } from '../lib/types'
import { taskStatus } from '../lib/nextStep'
import { CurrentLevelCard } from './roadmap/CurrentLevelCard'
import { LevelRow } from './roadmap/LevelRow'

export { KIND, KindChip } from './roadmap/kind'

type Rows = Map<string, Pick<ProgressRow, 'status' | 'source'>>

/**
 * Mobile-first path: finished levels shrink to one line (folded when there are many), the current level is
 * expanded with a per-task strip, and upcoming levels are short rows so the whole journey fits on a phone.
 */
export function RoadmapPath({ state, meta, rows, hrefFor, viewAll }: { state: TrackState; meta: TrackMeta; rows: Rows; hrefFor: (l: LevelState) => string; viewAll?: boolean }) {
  const [showDone, setShowDone] = useState(false)
  const finished = state.pct >= 1
  const cur = finished ? undefined : state.levels[state.currentIndex]
  const done = state.levels.filter((l) => l.complete && l !== cur)
  const before = state.levels.slice(0, state.currentIndex).filter((l) => !l.complete) // only when a placement skipped tasks
  const after = cur ? state.levels.slice(state.currentIndex + 1) : []
  const fold = !showDone && done.length > 2 && !finished
  const shownDone = fold ? done.slice(-1) : done
  const placed = (l: LevelState) => l.tasks.some((t) => rows.get(t.id)?.source === 'placement')
  const next = cur?.tasks.find((t) => taskStatus(rows.get(t.id)) === 'todo')
  const row = (l: LevelState, i = -1) => <LevelRow key={l.level.id} l={l} meta={meta} href={hrefFor(l)} viewAll={viewAll} placed={placed(l)} upNext={i === 0 && !l.unlocked} />

  return (
    <div data-testid="roadmap">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink-400">
        <span>{state.completedLevels} of {state.levels.length} levels done · {state.done}/{state.total} tasks</span>
        <span className="font-semibold text-ink-300">{Math.round(state.pct * 100)}% of the roadmap</span>
      </div>
      <ol className="relative flex flex-col before:absolute before:top-4 before:bottom-4 before:left-[29px] before:w-[2px] before:rounded-full before:bg-white/[0.07]">
        {fold && (
          <li className="relative">
            <button onClick={() => setShowDone(true)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm hover:bg-white/[0.04]" data-testid="show-done">
              <span className="relative z-10 grid h-9 w-9 place-items-center rounded-xl text-xs font-extrabold text-white" style={{ background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` }}>✓{done.length - 1}</span>
              <span className="flex-1 font-semibold text-ink-200">{done.length - 1} more levels completed</span>
              <ChevronDown size={16} className="text-ink-400" />
            </button>
          </li>
        )}
        {shownDone.map((l) => row(l))}
        {before.map((l) => row(l))}
        {cur && <CurrentLevelCard l={cur} meta={meta} rows={rows} next={next} href={hrefFor(cur)} who={viewAll ? 'Current level' : 'You are here'} />}
        {after.length > 0 && <li className="relative z-10 mt-2 mb-1 ml-14 text-[11px] font-bold tracking-wider text-ink-400 uppercase">Coming up</li>}
        {after.map((l, i) => row(l, i))}
      </ol>
    </div>
  )
}
