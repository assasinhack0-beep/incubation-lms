import type { Task, TrackMeta } from '../../content'
import type { ProgressRow } from '../../lib/types'
import { taskStatus } from '../../lib/nextStep'
import { cx } from '../ui'

const LABEL = { done: 'done', review: 'in review', changes: 'needs changes', todo: 'to do' } as const

/** One segment per task (Khan-style mastery squares): see at a glance what is done, waiting or open. */
export function TaskStrip({ tasks, rows, meta, nextId }: { tasks: Task[]; rows: Map<string, Pick<ProgressRow, 'status'>>; meta: TrackMeta; nextId?: string }) {
  return (
    <div className="flex gap-1" role="list" aria-label="Tasks in this level">
      {tasks.map((t) => {
        const s = taskStatus(rows.get(t.id))
        return (
          <span
            key={t.id}
            role="listitem"
            title={`${t.title}: ${LABEL[s]}`}
            aria-label={`${t.title}: ${LABEL[s]}`}
            className={cx(
              'h-2 min-w-0 flex-1 rounded-full',
              s === 'review' && 'bg-amber-400/80',
              s === 'changes' && 'bg-rose-400',
              s === 'todo' && (t.id === nextId ? 'animate-pulse bg-white/40' : 'bg-white/10'),
            )}
            style={s === 'done' ? { background: `linear-gradient(90deg, ${meta.from}, ${meta.to})` } : undefined}
          />
        )
      })}
    </div>
  )
}

export function StripLegend({ meta }: { meta: TrackMeta }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-400">
      <span><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: meta.from }} />done</span>
      <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />in review</span>
      <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-400" />needs changes</span>
      <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-white/20" />to do</span>
    </div>
  )
}
