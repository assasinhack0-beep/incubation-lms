import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { LateComer, LeaveRequest } from '../types'
import { monthStart, pkDay } from '../attendance'
import { fromBoot } from './boot'

/** Leave requests and the monthly "Late comer" list. Small, bounded payloads. */

const LEAVE_COLS = 'id,student_id,day_from,day_to,reason,status,decided_at,decision_note,created_at'
export const leaveKey = ['leave'] as const

/** A student's own requests (RLS limits to theirs), or for staff: pending + decided in the last 30 days. */
export function useLeaveRequests(mode: 'mine' | 'staff', enabled = true) {
  return useQuery({
    queryKey: [...leaveKey, mode],
    enabled,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const b = mode === 'staff' ? await fromBoot<LeaveRequest[]>('leave') : undefined
      if (b) return b
      let q = supabase.from('leave_requests').select(LEAVE_COLS).order('created_at', { ascending: false }).limit(mode === 'mine' ? 10 : 100)
      if (mode === 'staff') q = q.or(`status.eq.pending,decided_at.gte.${new Date(Date.now() - 30 * 86400000).toISOString()}`)
      const { data, error } = await q
      if (error) throw error
      return data as LeaveRequest[]
    },
  })
}

export function useRequestLeave() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { from: string; to: string; reason: string }) => {
      const { error } = await supabase.rpc('request_leave', { p_from: v.from, p_to: v.to, p_reason: v.reason })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: leaveKey }),
  })
}

export function useCancelLeave() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      const { error } = await supabase.rpc('cancel_leave', { p_id: id })
      if (error) throw error
      return id
    },
    onSuccess: (id) => qc.setQueryData<LeaveRequest[]>([...leaveKey, 'mine'], (rows = []) => rows.map((r) => (r.id === id ? { ...r, status: 'cancelled' } : r))),
  })
}

export function useDecideLeave() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { id: number; approve: boolean; note?: string }) => {
      const { error } = await supabase.rpc('decide_leave', { p_id: v.id, p_approve: v.approve, p_note: v.note?.trim() || null })
      if (error) throw error
      return v
    },
    onSuccess: (v) => {
      qc.setQueryData<LeaveRequest[]>([...leaveKey, 'staff'], (rows = []) =>
        rows.map((r) => (r.id === v.id ? { ...r, status: v.approve ? 'approved' : 'rejected', decided_at: new Date().toISOString(), decision_note: v.note?.trim() || null } : r)),
      )
      if (v.approve) qc.invalidateQueries({ queryKey: ['attendance'] })
    },
  })
}

/** Students with 4+ lates this month (students: their batch; staff: the students they look after). */
export function useLateComers(enabled = true) {
  const month = monthStart(pkDay())
  return useQuery({
    queryKey: ['late-comers', month],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const b = await fromBoot<LateComer[]>('late')
      if (b) return b
      const { data, error } = await supabase.rpc('late_comers', { p_month: month })
      if (error) {
        if (error.code === 'PGRST202') return [] as LateComer[] // migration not run yet
        throw error
      }
      return data as LateComer[]
    },
  })
}

export function useIsLateComer() {
  const q = useLateComers()
  return (id: string | undefined) => !!id && !!q.data?.some((x) => x.student_id === id)
}
