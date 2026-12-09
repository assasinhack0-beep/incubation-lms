import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { loadTrack, type TrackId } from '../content'
import type { Announcement, AppConfig, AppSettings, AttendanceRow, AttendanceStatus, OutreachLog, OverviewRow, Profile, ProgressRow, ProgressStatus, PushStatus, QueueRow } from './types'
import { dayKey } from './progress'

/**
 * Data-access layer. Rules that keep egress tiny:
 *  - select only the columns the UI uses
 *  - long staleTime + no refetch on window focus (set in main.tsx)
 *  - mutations patch the cache instead of refetching lists
 *  - no realtime subscriptions
 */

const PROGRESS_COLS = 'task_id,level_id,status,proof,feedback,reviewed_at,updated_at'
const PROFILE_COLS = 'id,email,full_name,role,track_id,batch,is_active,created_at,last_seen_at,notify_off'
const ATT_COLS = 'student_id,day,status,source,marked_at,distance_m,accuracy_m,note'

export const qk = {
  profile: (id: string) => ['profile', id] as const,
  progress: (id: string) => ['progress', id] as const,
  outreach: (id: string) => ['outreach', id] as const,
  overview: ['admin', 'overview'] as const,
  queue: ['admin', 'queue'] as const,
  track: (id: TrackId) => ['track', id] as const,
  config: ['config'] as const,
  attendance: (scope: string, from: string, to: string) => ['attendance', scope, from, to] as const,
  announcements: ['announcements'] as const,
  settings: ['admin', 'settings'] as const,
  pushStatus: ['admin', 'push'] as const,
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
  let { data, error } = await supabase.from('profiles').select(PROFILE_COLS).eq('id', id).single()
  // Before the attendance/push SQL is run, notify_off does not exist yet: keep working without it.
  if (error?.code === '42703') ({ data, error } = await supabase.from('profiles').select(PROFILE_COLS.replace(',notify_off', '')).eq('id', id).single())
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

// ---------------------------------------------------------------- attendance, settings, announcements

export function useAppConfig() {
  return useQuery({
    queryKey: qk.config,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('app_config')
      if (error) throw error
      return data as AppConfig
    },
  })
}

/** Attendance rows for one student, or for everyone (scope "all", trainers only). */
export function useAttendance(scope: string | undefined, from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: qk.attendance(scope ?? '', from, to),
    enabled: !!scope && enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      let q = supabase.from('attendance').select(ATT_COLS).gte('day', from).lte('day', to)
      if (scope !== 'all') q = q.eq('student_id', scope!)
      const { data, error } = await q.order('day').limit(5000)
      if (error) throw error
      return data as AttendanceRow[]
    },
  })
}

export function useMarkAttendance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (fix: { lat: number; lng: number; accuracy: number }) => {
      const { data, error } = await supabase.rpc('mark_attendance', { p_lat: fix.lat, p_lng: fix.lng, p_accuracy: fix.accuracy })
      if (error) throw error
      return data as { day: string; status: AttendanceStatus; marked_at: string; distance_m: number; accuracy_m: number }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance'] }),
  })
}

export function useSetAttendance() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { studentId: string; day: string; status: AttendanceStatus | null; note?: string }) => {
      const { error } = await supabase.rpc('admin_set_attendance', {
        p_student: v.studentId, p_day: v.day, p_status: v.status, p_note: v.note?.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance'] }),
  })
}

export function useAdminSettings() {
  return useQuery({
    queryKey: qk.settings,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('app_settings')
        .select('att_place,att_lat,att_lng,att_radius_m,att_start,att_end,att_days,att_since,vapid_public_key,push_subject')
        .eq('id', 1)
        .single()
      if (error) throw error
      return data as AppSettings
    },
  })
}

export function useSaveSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (patch: Partial<Omit<AppSettings, 'att_since'>>) => {
      const { data, error } = await supabase
        .from('app_settings')
        .update(patch)
        .eq('id', 1)
        .select('att_place,att_lat,att_lng,att_radius_m,att_start,att_end,att_days,att_since,vapid_public_key,push_subject')
        .single()
      if (error) throw error
      return data as AppSettings
    },
    onSuccess: (row) => {
      qc.setQueryData(qk.settings, row)
      qc.invalidateQueries({ queryKey: qk.config })
    },
  })
}

export function usePushStatus(enabled = true) {
  return useQuery({
    queryKey: qk.pushStatus,
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_push_status')
      if (error) throw error
      return data as PushStatus
    },
  })
}

export function useAnnouncements() {
  return useQuery({
    queryKey: qk.announcements,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const since = new Date(Date.now() - 60 * 86400000).toISOString()
      const { data, error } = await supabase
        .from('announcements')
        .select('id,created_by,title,body,audience,audience_value,created_at')
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return data as Announcement[]
    },
  })
}

export function useCreateAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: Pick<Announcement, 'title' | 'body' | 'audience' | 'audience_value'>) => {
      const { data, error } = await supabase.from('announcements').insert(v).select('id,created_by,title,body,audience,audience_value,created_at').single()
      if (error) throw error
      return data as Announcement
    },
    onSuccess: (row) => qc.setQueryData<Announcement[]>(qk.announcements, (rows = []) => [row, ...rows]),
  })
}

export function useDeleteAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('announcements').delete().eq('id', id)
      if (error) throw error
      return id
    },
    onSuccess: (id) => qc.setQueryData<Announcement[]>(qk.announcements, (rows = []) => rows.filter((r) => r.id !== id)),
  })
}
