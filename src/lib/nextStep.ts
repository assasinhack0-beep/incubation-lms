import type { Task } from '../content'
import type { LevelState, TrackState } from './progress'
import type { ProgressRow } from './types'

export type TaskStatus = 'done' | 'review' | 'changes' | 'todo'

export function taskStatus(row?: Pick<ProgressRow, 'status'>): TaskStatus {
  if (!row) return 'todo'
  if (row.status === 'done' || row.status === 'approved') return 'done'
  if (row.status === 'submitted') return 'review'
  return 'changes'
}

export interface NextStep {
  kind: 'fix' | 'task' | 'waiting' | 'finished'
  level: LevelState
  task?: Task
  /** 1-based position of the task inside its level. */
  pos?: number
  /** Tasks in the current level that are not done yet (what stands between the student and the next level). */
  left: number
  /** The level that opens when the current one is finished. */
  unlocks?: LevelState
  /** Other tasks the trainer sent back, after the one shown. */
  moreFixes: { task: Task; level: LevelState }[]
}

/** The single most useful thing to do next: fix sent-back work first, then the first open task of the current level. */
export function nextStep(state: TrackState, rows: Map<string, Pick<ProgressRow, 'status'>>): NextStep {
  const cur = state.levels[state.currentIndex]
  const unlocks = state.levels[state.currentIndex + 1]
  const left = cur.total - cur.done
  const fixes = state.levels.filter((l) => l.unlocked).flatMap((l) => l.tasks.filter((t) => taskStatus(rows.get(t.id)) === 'changes').map((task) => ({ task, level: l })))
  const base = { left, unlocks: cur.complete ? undefined : unlocks }
  if (fixes.length) {
    const [f, ...moreFixes] = fixes
    return { ...base, kind: 'fix', level: f.level, task: f.task, pos: f.level.tasks.indexOf(f.task) + 1, moreFixes }
  }
  if (state.pct >= 1) return { ...base, kind: 'finished', level: cur, left: 0, moreFixes: [] }
  const i = cur.tasks.findIndex((t) => taskStatus(rows.get(t.id)) === 'todo')
  if (i >= 0) return { ...base, kind: 'task', level: cur, task: cur.tasks[i], pos: i + 1, moreFixes: [] }
  return { ...base, kind: 'waiting', level: cur, moreFixes: [] }
}

/** Link to a task on its level page; the level page scrolls to and highlights it. */
export const taskHref = (base: string, l: LevelState, t?: Task) => `${base}/level/${l.level.slug}${t ? `#task-${t.id}` : ''}`
