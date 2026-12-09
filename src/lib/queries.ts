import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { loadTrack, type TrackId } from '../content'
import type { OutreachLog, OverviewRow, Profile, ProgressRow, ProgressStatus, QueueRow } from './types'
import { dayKey } from './progress'

/**
 * Data-access layer. Rules that keep egress tiny:
 *  - select only the columns the UI uses
 *  - long staleTime + no refetch on window focus (set in main.tsx)
 *  - mutations patch the cache instead of refetching lists
 *  - no realtime subscriptions
 */

const PROGRESS_COLS = 'task_id,level_id,status,proof,feedback,reviewed_at,updated_at'
const PROFILE_COLS = 'id,email,full_name,role,track_id,batch,is_active,created_at,last_seen_at'

export const qk = {
  profile: (id: string) => ['profile', id] as const,
  progress: (id: string) => ['progress', id] as const,
  outreach: (id: string) => ['outreach', id] as const,
  overview: ['admin', 'overview'] as const,
  queue: ['admin', 'queue'] as const,
  track: (id: TrackId) => ['track', id] as const,
}

export function useTrack(id: TrackId | null | undefined) {
  return useQuery({
    queryKey: qk.track(id as TrackId),
    queryFn: () => loadTrack(id as TrackId),
    enabled: !!id,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

export async function fetchProfile(id: string) {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLS).eq('id', id).single()
  if (error) throw error
  return data as Profile
}

export function useProfile(id: string | undefined) {
  return useQuery({
    queryKey: qk.profile(id ?? ''),
    queryFn: () => fetchProfile(id!),
    enabled: !!id,
    staleTime: 10 * 60_000,
  })
}

export function useProgress(studentId: string | undefined) {
  return useQuery({
    queryKey: qk.progress(studentId ?? ''),
    enabled: !!studentId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('task_progress').select(PROGRESS_COLS).eq('student_id', studentId!)
      if (error) throw error
      return data as ProgressRow[]
    },
  })
}

export function useOutreach(studentId: string | undefined, days = 60) {
  return useQuery({
    queryKey: qk.outreach(studentId ?? ''),
    enabled: !!studentId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const since = new Date()
      since.setDate(since.getDate() - days)
      const { data, error } = await supabase
        .from('outreach_logs')
        .select('*')
        .eq('student_id', studentId!)
        .gte('day', dayKey(since))
        .order('day', { ascending: false })
      if (error) throw error
      return data as OutreachLog[]
    },
  })
}

/** Student: mark done / undo / submit proof. Optimistic, patches cache. */
export function useSaveTask(studentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { taskId: string; levelId: string; status: ProgressStatus | null; proof?: string }) => {
      if (v.status === null) {
        const { error } = await supabase.from('task_progress').delete().eq('student_id', studentId).eq('task_id', v.taskId)
        if (error) throw error
        return null
      }
      const { data, error } = await supabase
        .from('task_progress')
        .upsert({ student_id: studentId, task_id: v.taskId, level_id: v.levelId, status: v.status, proof: v.proof ?? null })
        .select(PROGRESS_COLS)
        .single()
      if (error) throw error
      return data as ProgressRow
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: qk.progress(studentId) })
      const prev = qc.getQueryData<ProgressRow[]>(qk.progress(studentId))
      qc.setQueryData<ProgressRow[]>(qk.progress(studentId), (rows = []) => {
        const rest = rows.filter((r) => r.task_id !== v.taskId)
        if (v.status === null) return rest
        const old = rows.find((r) => r.task_id === v.taskId)
        return [
          ...rest,
          {
            task_id: v.taskId, level_id: v.levelId, status: v.status, proof: v.proof ?? null,
            feedback: old?.feedback ?? null, reviewed_at: old?.reviewed_at ?? null, updated_at: new Date().toISOString(),
          },
        ]
      })
      return { prev }
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.progress(studentId), ctx.prev),
    onSuccess: (row, v) => {
      if (!row) return
      qc.setQueryData<ProgressRow[]>(qk.progress(studentId), (rows = []) => [...rows.filter((r) => r.task_id !== v.taskId), row])
    },
  })
}

export function useSaveOutreach(studentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (log: Omit<OutreachLog, 'student_id'>) => {
      const { data, error } = await supabase
        .from('outreach_logs')
        .upsert({ ...log, student_id: studentId })
        .select('*')
        .single()
      if (error) throw error
      return data as OutreachLog
    },
    onSuccess: (row) => {
      qc.setQueryData<OutreachLog[]>(qk.outreach(studentId), (rows = []) =>
        [row, ...rows.filter((r) => r.day !== row.day)].sort((a, b) => (a.day < b.day ? 1 : -1)),
      )
    },
  })
}

// ---------------------------------------------------------------- admin

export function useOverview() {
  return useQuery({
    queryKey: qk.overview,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_overview')
      if (error) throw error
      return data as OverviewRow[]
    },
  })
}

export function useReviewQueue() {
  return useQuery({
    queryKey: qk.queue,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('task_progress')
        .select(`student_id,${PROGRESS_COLS},profiles!task_progress_student_id_fkey(full_name,track_id,batch)`)
        .eq('status', 'submitted')
        .order('updated_at', { ascending: true })
        .limit(200)
      if (error) throw error
      return data as unknown as QueueRow[]
    },
  })
}

export function useReview() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { studentId: string; taskId: string; status: 'approved' | 'changes_requested'; feedback?: string }) => {
      const { data, error } = await supabase
        .from('task_progress')
        .update({ status: v.status, feedback: v.feedback?.trim() || null })
        .eq('student_id', v.studentId)
        .eq('task_id', v.taskId)
        .select(PROGRESS_COLS)
        .single()
      if (error) throw error
      return data as ProgressRow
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
