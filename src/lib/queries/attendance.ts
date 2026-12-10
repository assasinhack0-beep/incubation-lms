import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { AppConfig, AttendanceRow, AttendanceStatus } from '../types'
import { qk, ATT_COLS, ATT_LITE_COLS } from './keys'

/** App config visible to everyone, and attendance (read, mark, override). */
export const configQuery = queryOptions({
  queryKey: qk.config,
  staleTime: 30 * 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.rpc('app_config')
    if (error) throw error
    return data as AppConfig
  },
})

export function useAppConfig() {
  return useQuery(configQuery)
}

/** Attendance rows for one student, or for everyone (scope "all", trainers only). `lite` skips time, distance and note. */
export function useAttendance(scope: string | undefined, from: string, to: string, enabled = true, lite = false) {
  return useQuery({
    queryKey: qk.attendance(scope ?? '', from, to, lite),
    enabled: !!scope && enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      // PostgREST caps a response at 1000 rows: page through (30 students x 26 days = 780, so usually one call).
      const out: AttendanceRow[] = []
      for (let at = 0; at < 20000; at += 1000) {
        let q = supabase.from('attendance').select((lite ? ATT_LITE_COLS : ATT_COLS) as string).gte('day', from).lte('day', to)
        if (scope !== 'all') q = q.eq('student_id', scope!)
        const { data, error } = await q.order('day').order('student_id').range(at, at + 999)
        if (error) throw error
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
