import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import { syncCatalog } from '../aiCatalog'
import type { AiMode, AiReview } from '../types'
import { useAdminSettings } from './settings'

const AI_COLS = 'id,student_id,task_id,proof,mode,status,decision,confidence,feedback,reasoning,flags,applied,error,created_at'
const missing = (code?: string) => code === '42P01' || code === 'PGRST205' || code === 'PGRST202'

/** Is AI review switched on? (staff settings row, already cached for Settings) */
export function useAiEnabled() {
  return !!useAdminSettings().data?.ai_enabled
}

/** Latest AI result per student+task for the review queue. Polls only while a job is still running. */
export function useAiReviews(enabled: boolean) {
  return useQuery({
    queryKey: ['ai', 'reviews'],
    enabled,
    staleTime: 60_000,
    refetchInterval: (q) => ((q.state.data ?? []).some((r) => r.status === 'queued' || r.status === 'running') ? 8000 : false),
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString()
      const { data, error } = await supabase.from('ai_reviews').select(AI_COLS).neq('status', 'skipped').gte('created_at', since)
        .order('created_at', { ascending: false }).limit(300)
      if (missing(error?.code)) return [] as AiReview[]
      if (error) throw error
      const latest = new Map<string, AiReview>()
      for (const r of data as AiReview[]) if (!latest.has(`${r.student_id}:${r.task_id}`)) latest.set(`${r.student_id}:${r.task_id}`, r)
      return [...latest.values()]
    },
  })
}

export function useAiRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { studentId: string; taskId: string }) => {
      const { error } = await supabase.rpc('ai_request', { p_student: v.studentId, p_task_id: v.taskId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ai', 'reviews'] }),
  })
}

/** Per-task overrides (tasks without a row use the default for their proof type). */
export function useAiModes(enabled = true) {
  return useQuery({
    queryKey: ['ai', 'modes'],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('ai_task_modes').select('task_id,mode')
      if (missing(error?.code)) return null // AI migration not run yet
      if (error) throw error
      return new Map((data as { task_id: string; mode: AiMode }[]).map((r) => [r.task_id, r.mode]))
    },
  })
}

export function useSetAiMode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { taskId: string; mode: AiMode | null }) => {
      const { error } = await supabase.rpc('set_ai_mode', { p_task_id: v.taskId, p_mode: v.mode })
      if (error) throw error
    },
    onSuccess: (_d, v) => qc.setQueryData<Map<string, AiMode>>(['ai', 'modes'], (m) => {
      const n = new Map(m)
      if (v.mode) n.set(v.taskId, v.mode); else n.delete(v.taskId)
      return n
    }),
  })
}

export const defaultAiMode = (proof: string): AiMode => (proof === 'text' ? 'auto' : proof === 'link' ? 'assist' : 'manual')

/** Keep the server's copy of the task texts current while AI review is on (hash compare; usually a no-op). */
export function useCatalogSync() {
  const s = useAdminSettings()
  const on = !!s.data?.ai_enabled
  const hash = s.data?.catalog_hash
  useEffect(() => { if (on) syncCatalog(hash).catch(() => undefined) }, [on, hash])
}

export interface AiCheck {
  id: number; student_id: string; full_name: string; batch: string | null; track_id: string | null; avatar_version: number | null
  task_id: string; task_title: string | null; level_title: string | null; proof: string | null; decision: 'approve' | 'changes' | null
  confidence: number | null; feedback: string | null; reasoning: string | null; flags: string[]; decided_at: string; status: string
  /** The student's "What did you build?" (item 26 SQL). */
  proof_note?: string | null
}

/** AI decisions applied on their own that deserve a look (low confidence, suspected injection, page not reachable). */
export function useAiChecks(enabled: boolean) {
  return useQuery({
    queryKey: ['ai', 'checks'],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('ai_checks')
      if (missing(error?.code)) return [] as AiCheck[]
      if (error) throw error
      return data as AiCheck[]
    },
  })
}

export function useAiMarkChecked() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      const { error } = await supabase.rpc('ai_mark_checked', { p_id: id })
      if (error) throw error
    },
    onSuccess: (_d, id) => qc.setQueryData<AiCheck[]>(['ai', 'checks'], (l) => (l ?? []).filter((x) => x.id !== id)),
  })
}
