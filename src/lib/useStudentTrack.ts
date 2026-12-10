import { useEffect, useMemo } from 'react'
import { TRACK_BY_ID, type TrackId } from '../content'
import { useProgress, useTrack } from './queries'
import { computeTrack } from './progress'
import type { ProgressRow } from './types'
import { celebrateLevel } from '../components/celebrate'

/** Everything a roadmap screen needs for one student. */
export function useStudentTrack(studentId: string | undefined, trackId: TrackId | null | undefined) {
  const track = useTrack(trackId)
  const progress = useProgress(studentId)
  const rows = useMemo(() => new Map<string, ProgressRow>((progress.data ?? []).map((r) => [r.task_id, r])), [progress.data])
  const state = useMemo(() => (track.data ? computeTrack(track.data, rows) : null), [track.data, rows])
  return {
    track: track.data,
    meta: trackId ? TRACK_BY_ID[trackId] : null,
    rows,
    state,
    loading: track.isLoading || progress.isLoading,
    /** Only when there is nothing to show (a failed background refresh keeps the cached data). */
    error: (track.data ? null : track.error) ?? (progress.data ? null : progress.error),
  }
}

/**
 * Celebrate each level the first time the student sees it completed, whether it
 * completed by ticking the last task or by a trainer approving it later.
 */
export function useLevelCelebrations(studentId: string, s: ReturnType<typeof useStudentTrack>) {
  const { state, meta } = s
  useEffect(() => {
    if (!state || !meta) return
    const key = `celebrated:${studentId}:${meta.id}`
    const completed = state.levels.filter((l) => l.complete).map((l) => l.level.id)
    const raw = localStorage.getItem(key)
    if (raw === null) {
      localStorage.setItem(key, JSON.stringify(completed)) // first visit on this device: no fireworks for history
      return
    }
    const seen = new Set<string>(JSON.parse(raw))
    const fresh = state.levels.filter((l) => l.complete && !seen.has(l.level.id))
    if (fresh.length === 0) return
    localStorage.setItem(key, JSON.stringify(completed))
    const last = fresh[fresh.length - 1]
    const next = state.levels[last.level.number]
    celebrateLevel({
      title: last.level.title,
      subtitle: `+${last.xpTotal} XP earned. ${fresh.length > 1 ? `${fresh.length} levels completed!` : 'Amazing work, keep the streak alive.'}`,
      next: next?.unlocked ? `Level ${next.level.number}: ${next.level.title}` : undefined,
      colors: [meta.from, meta.to, '#ffffff'],
    })
  }, [state, meta, studentId])
}
