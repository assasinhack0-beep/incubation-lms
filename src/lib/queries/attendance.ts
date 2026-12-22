import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { AppConfig, AttendanceRow, AttendanceStatus } from '../types'
import { qk, ATT_COLS, ATT_LITE_COLS, ATT_OUT_COLS } from './keys'
import { fromBoot } from './boot'

/** App config visible to everyone, and attendance (read, mark, override). */
export const configQuery = queryOptions({
  queryKey: qk.config,
  staleTime: 30 * 60_000,
  queryFn: async () => {
    const b = await fromBoot<AppConfig>('config')
    if (b) return b
    const { data, error } = await supabase.rpc('app_config')
    if (error) throw error
    return data as AppConfig
  },
})

export function useAppConfig() {
  return useQuery(configQuery)
}

let noOutCols = false

/** Attendance rows for one student, or for everyone (scope "all", trainers only). `lite` skips time, distance and note. */
export function useAttendance(scope: string | undefined, from: string, to: string, enabled = true, lite = false) {
  return useQuery({
    queryKey: qk.attendance(scope ?? '', from, to, lite),
    enabled: !!scope && enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      // PostgREST caps a response at 1000 rows: page through (30 students x 26 days = 780, so usually one call).
      const out: AttendanceRow[] = []
      const base = lite ? ATT_LITE_COLS : ATT_COLS
      for (let at = 0; at < 20000; at += 1000) {
        const page = (cols: string) => {
          let q = supabase.from('attendance').select(cols).gte('day', from).lte('day', to)
          if (scope !== 'all') q = q.eq('student_id', scope!)
          return q.order('day').order('student_id').range(at, at + 999)
        }
        let { data, error } = await page(noOutCols ? base : `${base},${lite ? 'left_at,out_source,left_early' : ATT_OUT_COLS}`)
        // Before the time-out SQL the columns do not exist: read without them.
        if (error?.code === '42703' && !noOutCols) {
          noOutCols = true
          ;({ data, error } = await page(base))
        }
        if (error || !data) throw error
        out.push(...(data as unknown as AttendanceRow[]))
        if (data.length < 1000) break
      }
      return out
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
    // Patch the cached ranges instead of refetching them (students only cache their own rows).
    onSuccess: (r) =>
      patchAttendance(qc, (scope) => scope !== 'all', r.day, (old) => ({
        student_id: old?.student_id ?? '', note: null, ...r, source: 'gps',
        ...(noOutCols ? {} : { left_at: null, out_source: null, left_early: false }), // shows the Time out button
      })),
  })
}

/** Replace (or remove, when make returns null) one day's row in every cached attendance range that holds it. */
function patchAttendance(qc: QueryClient, scopeOk: (scope: string) => boolean, day: string, make: (old?: AttendanceRow) => AttendanceRow | null, student?: string) {
  for (const [key, rows] of qc.getQueriesData<AttendanceRow[]>({ queryKey: ['attendance'] })) {
    const [, scope, from, to] = key as [string, string, string, string]
    if (!rows || !scopeOk(scope) || day < from || day > to) continue
    const who = student ?? scope
    const old = rows.find((x) => x.student_id === who && x.day === day)
    const next = make(old ? old : ({ student_id: who } as AttendanceRow))
    const rest = rows.filter((x) => x !== old)
    qc.setQueryData(key, next ? [...rest, { ...next, student_id: who }].sort((a, b) => a.day.localeCompare(b.day)) : rest)
  }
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
    onSuccess: (_, v) =>
      patchAttendance(qc, (scope) => scope === 'all' || scope === v.studentId, v.day, (old) =>
        v.status ? { ...(old as AttendanceRow), day: v.day, status: v.status, source: 'manual', marked_at: new Date().toISOString(), note: v.note?.trim() || null, distance_m: null, accuracy_m: null } : null,
      v.studentId),
  })
}

type TimeOutResult = { day: string; left_at: string; left_early: boolean; out_distance_m: number; out_accuracy_m: number; end_time: string | null; minutes: number | null }

/** Student time out (check-out): the server checks the radius, the day and that they marked in. */
export function useTimeOut() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (fix: { lat: number; lng: number; accuracy: number }) => {
      const { data, error } = await supabase.rpc('time_out', { p_lat: fix.lat, p_lng: fix.lng, p_accuracy: fix.accuracy })
      if (error) throw error
      return data as TimeOutResult
    },
    onSuccess: (r) =>
      patchAttendance(qc, (scope) => scope !== 'all', r.day, (old) =>
        old?.status ? { ...old, left_at: r.left_at, out_source: 'gps', left_early: r.left_early, out_distance_m: r.out_distance_m } : null),
  })
}

/** Trainer sets, changes or clears (time null) a student's time out for one day, with a note. */
export function useSetTimeOut() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { studentId: string; day: string; time: string | null; note?: string }) => {
      const { error } = await supabase.rpc('admin_set_time_out', {
        p_student: v.studentId, p_day: v.day, p_time: v.time, p_note: v.note?.trim() || null,
      })
      if (error) throw error
    },
    // Early or on time depends on the student's end time: let the server say (refetch the ranges).
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance'] }),
  })
}
