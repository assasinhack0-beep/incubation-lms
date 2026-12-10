import type { Task, Track } from '../content'
import type { ProgressRow } from './types'

export interface PlacementPreview {
  complete: Task[]
  takeBack: Task[]
  backToReview: Task[]
  reset: Task[]
  xpDelta: number
}

const isDoneRow = (r?: ProgressRow) => r?.status === 'done' || r?.status === 'approved'

/**
 * What admin_set_level will change, computed the same way the database does it, for the confirm dialog.
 * Levels before `level` get completed (except tasks in `skip`); placement marks from `level` up, or on skipped
 * tasks, are taken back (back to review when they covered real proof); `reset` also clears own work from `level` up.
 */
export function previewPlacement(track: Track, rows: Map<string, ProgressRow>, level: number, skip: Set<string>, reset: boolean): PlacementPreview {
  const complete: Task[] = [], takeBack: Task[] = [], backToReview: Task[] = [], cleared: Task[] = []
  let xp = 0
  for (const l of track.levels) {
    for (const t of l.tasks.filter((x) => !x.retired)) {
      const r = rows.get(t.id)
      const before = l.number < level
      if (before && !skip.has(t.id)) {
        if (!isDoneRow(r)) { complete.push(t); xp += t.xp }
        continue
      }
      if (r?.source === 'placement') {
        xp -= t.xp
        if (r.proof?.trim() && !reset) backToReview.push(t)
        else takeBack.push(t)
      } else if (reset && !before && r) {
        cleared.push(t)
        if (isDoneRow(r)) xp -= t.xp
      }
    }
  }
  return { complete, takeBack, backToReview, reset: cleared, xpDelta: xp }
}
