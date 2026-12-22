import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import { explain } from '../errors'
import { loadTrack, type TrackId } from '../../content'
import type { OutreachLog, Profile, ProgressRow, ProgressStatus } from '../types'
import { dayKey } from '../progress'
import { qk, PROGRESS_COLS, PROGRESS_FULL_COLS, PROGRESS_NOTE_COLS, PROFILE_COLS } from './keys'
import { fromBoot } from './boot'

/** Roadmap content, a profile, and a student's own progress and outreach. */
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
  // Before newer SQL is run, some columns do not exist yet: drop them and keep working.
  if (error?.code === '42703') ({ data, error } = await supabase.from('profiles').select(PROFILE_COLS.replace(',username', '')).eq('id', id).single())
  if (error?.code === '42703') ({ data, error } = await supabase.from('profiles').select(PROFILE_COLS.replace(',batches,avatar_version,username', '')).eq('id', id).single())
  if (error?.code === '42703') ({ data, error } = await supabase.from('profiles').select(PROFILE_COLS.replace(',notify_off,permissions,batches,avatar_version,username', '')).eq('id', id).single())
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

/** Shared with main.tsx, which starts this request at boot for returning students. */
export const progressQuery = (studentId: string | undefined) =>
  queryOptions({
    queryKey: qk.progress(studentId ?? ''),
    enabled: !!studentId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const b = await fromBoot<ProgressRow[]>('progress', studentId)
      if (b) return b
      const run = (cols: string) => supabase.from('task_progress').select(cols).eq('student_id', studentId!)
      let { data, error } = await run(PROGRESS_NOTE_COLS)
      if (error?.code === '42703') ({ data, error } = await run(PROGRESS_FULL_COLS)) // AI-fixes SQL not run yet
      if (error?.code === '42703') ({ data, error } = await run(PROGRESS_COLS)) // placement SQL not run yet
      if (error) throw error
      return data as unknown as ProgressRow[]
    },
  })

export function useProgress(studentId: string | undefined) {
  return useQuery(progressQuery(studentId))
}

export function useOutreach(studentId: string | undefined, days = 60) {
  return useQuery({
    queryKey: qk.outreach(studentId ?? ''),
    enabled: !!studentId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const b = await fromBoot<OutreachLog[]>('outreach', studentId)
      if (b && days === 60) return b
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
    // Safe to queue: saving a tick or proof twice gives the same result. Offline, the tick shows at once
    // and is sent when the connection is back (OfflineBanner says how many are waiting).
    networkMode: 'online',
    // A tick that failed on the way out (connection dropped) waits for the connection and goes again.
    retry: (n, e) => n < 5 && explain(e).kind === 'offline',
    mutationFn: async (v: { taskId: string; levelId: string; status: ProgressStatus | null; proof?: string; note?: string }) => {
      if (v.status === null) {
        const { error } = await supabase.from('task_progress').delete().eq('student_id', studentId).eq('task_id', v.taskId)
        if (error) throw error
        return null
      }
      const base = { student_id: studentId, task_id: v.taskId, level_id: v.levelId, status: v.status, proof: v.proof ?? null }
      const note = v.note === undefined ? {} : { proof_note: v.note.trim() || null }
      const up = (row: object) => supabase.from('task_progress').upsert(row).select(PROGRESS_COLS).single()
      let { data, error } = await up({ ...base, ...note })
      if (error?.code === 'PGRST204' && v.note !== undefined) ({ data, error } = await up(base)) // note column not there yet
      if (error) throw error
      return { ...(data as unknown as ProgressRow), ...(v.note === undefined ? {} : { proof_note: v.note.trim() || null }) }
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
