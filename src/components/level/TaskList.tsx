import { motion } from 'motion/react'
import type { TrackMeta } from '../../content'
import type { LevelState } from '../../lib/progress'
import type { ProgressRow } from '../../lib/types'
import { TaskCard } from './TaskCard'
import type { Mode } from './types'

export function TaskList({ l, rows, mode, meta, onLevelChange }: { l: LevelState; rows: Map<string, ProgressRow>; mode: Mode; meta: TrackMeta; onLevelChange?: () => void }) {
  return (
    <div className="mt-6 flex flex-col gap-3">
      {l.tasks.map((t, i) => (
        <motion.div key={t.id} id={`task-${t.id}`} className="scroll-mt-24 rounded-2xl" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }}>
          <TaskCard task={t} levelId={l.level.id} row={rows.get(t.id)} mode={mode} meta={meta} onChange={onLevelChange} />
        </motion.div>
      ))}
    </div>
  )
}
