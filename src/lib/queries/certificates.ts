import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { Certificate, CertCheck, CertListRow, CertSettings } from '../types'

/** Item 17: certificates. Lists are small (one row per student) and refreshed after each change. */
export const CERT_COLS = 'id,student_id,full_name,track_id,track_title,started_on,completed_on,stats,signers,org,issued_at,issued_by_name,version,reissued_at,revoked_at,revoke_reason'
const missing = (e: { code?: string } | null) => e?.code === '42P01' || e?.code === 'PGRST205' || e?.code === 'PGRST202'

export const certKeys = {
  mine: (id: string) => ['cert', 'mine', id] as const,
  list: ['cert', 'list'] as const,
  issued: ['cert', 'issued'] as const,
  settings: ['cert', 'settings'] as const,
}

/** The signed-in student's certificates (newest first; a revoked one stays visible with its reason). */
export function useMyCertificates(studentId: string) {
  return useQuery({
    queryKey: certKeys.mine(studentId),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('certificates').select(CERT_COLS).eq('student_id', studentId).order('issued_at', { ascending: false })
      if (missing(error)) return [] as Certificate[]
      if (error) throw error
      return data as Certificate[]
    },
  })
}

/** Student finished: ask the server to issue (no-op if one exists, auto-issue is off, or not finished). */
export function useClaimCertificate(studentId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('claim_certificate')
      if (error) throw error
      return data as string | null
    },
    onSuccess: (id) => { if (id) qc.invalidateQueries({ queryKey: certKeys.mine(studentId) }) },
  })
}

export function useCertList(enabled = true) {
  return useQuery({
    queryKey: certKeys.list,
    enabled,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('cert_list')
      if (error) throw error
      return data as CertListRow[]
    },
  })
}

/** Every certificate in scope, including revoked ones (RLS: batch scope). */
export function useIssuedCertificates(enabled = true) {
  return useQuery({
    queryKey: certKeys.issued,
    enabled,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('certificates').select(CERT_COLS).order('issued_at', { ascending: false }).limit(500)
      if (error) throw error
      return data as Certificate[]
    },
  })
}

function useCertMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: certKeys.list })
      qc.invalidateQueries({ queryKey: certKeys.issued })
    },
  })
}

const call = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data
}

export const useIssueCertificate = () =>
  useCertMutation((v: { studentId: string; started?: string | null }) => call('issue_certificate', { p_student: v.studentId, p_started: v.started || null }) as Promise<string>)
export const useReissueCertificate = () =>
  useCertMutation((v: { id: string; started?: string | null }) => call('reissue_certificate', { p_id: v.id, p_started: v.started || null }))
export const useRevokeCertificate = () =>
  useCertMutation((v: { id: string; reason: string }) => call('revoke_certificate', { p_id: v.id, p_reason: v.reason }))

export function useCertSettings(enabled = true) {
  return useQuery({
    queryKey: certKeys.settings,
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('cert_settings_get')
      if (missing(error)) return null
      if (error) throw error
      return data as CertSettings
    },
  })
}

export function useSaveCertSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (s: CertSettings) => call('cert_settings_save', { p: s }),
    onSuccess: (_d, s) => qc.setQueryData(certKeys.settings, s),
  })
}

/** Public check (works signed out). */
export async function checkCertificate(id: string): Promise<CertCheck> {
  const { data, error } = await supabase.rpc('verify_certificate', { p_id: id })
  if (error) throw error
  return data as CertCheck
}
