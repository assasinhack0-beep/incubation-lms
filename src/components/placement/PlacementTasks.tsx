import type { Track } from '../../content'
import type { ProgressRow } from '../../lib/types'
import { cx } from '../ui'

/** Tasks in the levels before the chosen one, each with a tick: ticked = marked complete by the placement. */
export function PlacementTasks({ track, level, rows, skip, toggle }: { track: Track; level: number; rows: Map<string, ProgressRow>; skip: Set<string>; toggle: (id: string) => void }) {
  const levels = track.levels.filter((l) => l.number < level)
  if (!levels.length) return <p className="text-sm text-ink-400">Level 1 has no earlier levels.</p>
  return (
    <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
      {levels.map((l) => (
        <div key={l.id}>
          <div className="mb-1 text-xs font-bold text-ink-300">Level {l.number}: {l.title}</div>
          {l.tasks.filter((t) => !t.retired).map((t) => {
            const r = rows.get(t.id)
            const own = (r?.status === 'done' || r?.status === 'approved') && r.source !== 'placement'
            return (
              <label key={t.id} className={cx('flex items-start gap-2 rounded-lg px-2 py-1 text-sm', own ? 'text-ink-400' : 'hover:bg-white/[0.04]')}>
                <input type="checkbox" className="mt-0.5" checked={own || !skip.has(t.id)} disabled={own} onChange={() => toggle(t.id)} />
                <span className="flex-1">{t.title}{own && <em className="ml-1 text-xs not-italic text-emerald-300">done by student</em>}{r?.status === 'submitted' && <em className="ml-1 text-xs not-italic text-amber-300">in review</em>}</span>
                <span className="text-xs text-ink-400">{t.xp} XP</span>
              </label>
            )
          })}
        </div>
      ))}
    </div>
  )
}
