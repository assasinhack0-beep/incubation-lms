import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { StudentTiming } from '../types'

/** Item 16: personal timings of the students a trainer looks after (RLS: batch scope). Only students who
 *  have one are returned, so this stays a few rows; refreshed after every change. */
export const timingsKey = ['timings'] as const

export function useTimings(enabled = true) {
  return useQuery({
    queryKey: timingsKey,
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('student_schedules')
        .select('student_id,valid_from,valid_to,reason,updated_at,days:student_schedule_days(dow,arrive,late_after,leave_at)')
      // Before the timings SQL is run the table does not exist: nobody has a personal timing.
      if (error?.code === '42P01' || error?.code === 'PGRST205') return new Map<string, StudentTiming>()
      if (error) throw error
      return new Map((data as StudentTiming[]).map((t) => [t.student_id, { ...t, days: [...t.days].sort((a, b) => a.dow - b.dow) }]))
    },
  })
}

/** Getter like useIsLateComer: the personal timing of a student, if any. */
export function useTimingOf(enabled = true) {
  const q = useTimings(enabled)
  return (id: string | undefined) => (id ? q.data?.get(id) : undefined)
}

export interface TimingInput {
  studentId: string
  days: { dow: number; arrive: string; late_after: string; leave: string | null }[]
  from: string | null
  to: string | null
  reason: string
}

export function useSetTiming() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: TimingInput) => {
      const { error } = await supabase.rpc('set_student_timing', { p_student: v.studentId, p_days: v.days, p_from: v.from, p_to: v.to, p_reason: v.reason })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: timingsKey }),
  })
}

export function useClearTiming() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (studentId: string) => {
      const { error } = await supabase.rpc('clear_student_timing', { p_student: studentId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: timingsKey }),
  })
}
