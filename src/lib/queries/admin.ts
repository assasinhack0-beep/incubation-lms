import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import { loadTrack, type TrackId } from '../../content'
import type { OverviewRow, ProgressRow, QueueRow } from '../types'
import { qk, PROGRESS_COLS } from './keys'
import { fromBoot } from './boot'

/** Trainer views and actions: overview, review queue, reviews, user admin RPCs. */
export function useOverview() {
  return useQuery({
    queryKey: qk.overview,
    staleTime: 5 * 60_000, // "Refresh" button and mutations update it sooner
    queryFn: async () => {
      const b = await fromBoot<OverviewRow[]>('overview')
      if (b) return b
      const { data, error } = await supabase.rpc('admin_overview')
      if (error) throw error
      return data as OverviewRow[]
    },
  })
}

export function useReviewQueue(enabled = true) {
  return useQuery({
    queryKey: qk.queue,
    enabled,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const b = await fromBoot<QueueRow[]>('queue')
      if (b) return b
      const run = (who: string, note = true) => supabase
        .from('task_progress')
        .select(`student_id,${PROGRESS_COLS}${note ? ',proof_note' : ''},profiles!task_progress_student_id_fkey(${who})`)
        .eq('status', 'submitted')
        .order('updated_at', { ascending: true })
        .limit(200)
      let { data, error } = await run('full_name,track_id,batch,avatar_version')
      if (error?.code === '42703') ({ data, error } = await run('full_name,track_id,batch,avatar_version', false)) // note SQL not run yet
      if (error?.code === '42703') ({ data, error } = await run('full_name,track_id,batch', false)) // photos SQL not run yet
      if (error) throw error
      return data as unknown as QueueRow[]
    },
  })
}

export interface ReviewVars {
  studentId: string
  trackId: TrackId | null | undefined
  taskId: string
  status: 'approved' | 'changes_requested'
  feedback?: string
}

/** Titles from the roadmap content, so the student's notification can say what was reviewed. */
async function reviewContext(trackId: TrackId | null | undefined, taskId: string) {
  if (!trackId) return {}
  const track = await loadTrack(trackId)
  const i = track.levels.findIndex((l) => l.tasks.some((t) => t.id === taskId))
  if (i < 0) return {}
  const level = track.levels[i]
  const next = track.levels[i + 1]
  return {
    task_title: level.tasks.find((t) => t.id === taskId)?.title,
    level_number: level.number,
    level_title: level.title,
    level_slug: level.slug,
    level_task_ids: level.tasks.filter((t) => !t.retired).map((t) => t.id),
    next_number: next?.number,
    next_title: next?.title,
    next_slug: next?.slug,
  }
}

export function useReview() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: ReviewVars) => {
      const { data, error } = await supabase.rpc('admin_review', {
        p_student: v.studentId,
        p_task_id: v.taskId,
        p_status: v.status,
        p_feedback: v.feedback?.trim() || null,
        p_ctx: await reviewContext(v.trackId, v.taskId),
      })
      if (error?.code === 'PGRST202') {
        // admin_review not installed yet (attendance/push SQL not run): plain update, no notification.
        const res = await supabase
          .from('task_progress')
          .update({ status: v.status, feedback: v.feedback?.trim() || null })
          .eq('student_id', v.studentId)
          .eq('task_id', v.taskId)
          .select(PROGRESS_COLS)
          .single()
        if (res.error) throw res.error
        return res.data as ProgressRow
      }
      if (error) throw error
      const r = data as ProgressRow & { student_id: string }
      return {
        task_id: r.task_id, level_id: r.level_id, status: r.status, proof: r.proof,
        feedback: r.feedback, reviewed_at: r.reviewed_at, updated_at: r.updated_at,
      } as ProgressRow
    },
    onSuccess: (row, v) => {
      qc.setQueryData<QueueRow[]>(qk.queue, (rows) => rows?.filter((r) => !(r.student_id === v.studentId && r.task_id === v.taskId)))
      qc.setQueryData<ProgressRow[]>(qk.progress(v.studentId), (rows) =>
        rows ? [...rows.filter((r) => r.task_id !== v.taskId), row] : rows,
      )
      qc.setQueryData<OverviewRow[]>(qk.overview, (rows) =>
        rows?.map((r) =>
          r.id !== v.studentId
            ? r
            : {
                ...r,
                pending_count: Math.max(0, r.pending_count - 1),
                changes_count: r.changes_count + (v.status === 'changes_requested' ? 1 : 0),
                done_ids: v.status === 'approved' ? [...r.done_ids, v.taskId] : r.done_ids,
              },
        ),
      )
    },
  })
}

export function useAdminAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { fn: string; args: Record<string, unknown> }) => {
      const { data, error } = await supabase.rpc(v.fn, v.args)
      if (error) throw error
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.overview }),
  })
}
