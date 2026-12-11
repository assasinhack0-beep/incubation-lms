import { useMemo } from 'react'
import { useInfiniteQuery, useQueryClient, useMutation, type InfiniteData } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { Announcement, AuditRow } from '../types'

/** Lists that grow forever are fetched in pages (keyset on created_at / at), newest first. */

const ANN_COLS = 'id,created_by,title,body,audience,audience_value,audience_label,created_at'
const ANN_PAGE = 20
const AUDIT_PAGE = 50
export const annKey = ['announcements'] as const
export const auditKey = ['admin', 'audit'] as const

type Pages<T> = InfiniteData<T[], unknown>

function flat<T>(d: InfiniteData<T[], unknown> | undefined) {
  return d?.pages.flat() ?? []
}

export function useAnnouncements() {
  const q = useInfiniteQuery({
    queryKey: annKey,
    staleTime: 10 * 60_000,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      let r = supabase.from('announcements').select(ANN_COLS).order('created_at', { ascending: false }).limit(ANN_PAGE)
      if (pageParam) r = r.lt('created_at', pageParam)
      const { data, error } = await r
      if (error) throw error
      return data as Announcement[]
    },
    getNextPageParam: (last) => (last.length === ANN_PAGE ? last[last.length - 1].created_at : null),
  })
  const data = useMemo(() => (q.data ? flat(q.data) : undefined), [q.data])
  return { ...q, data }
}

function patchFirst<T>(fn: (rows: T[]) => T[], all = false) {
  return (d: Pages<T> | undefined) =>
    d ? { ...d, pages: d.pages.map((p, i) => (all || i === 0 ? fn(p) : p)) } : d
}

export function useCreateAnnouncement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: Pick<Announcement, 'title' | 'body' | 'audience' | 'audience_value'>) => {
      const { data, error } = await supabase.from('announcements').insert(v).select(ANN_COLS).single()
      if (error) throw error
      return data as Announcement
    },
    onSuccess: (row) => qc.setQueryData<Pages<Announcement>>(annKey, patchFirst<Announcement>((rows) => [row, ...rows])),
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
    onSuccess: (id) => qc.setQueryData<Pages<Announcement>>(annKey, patchFirst<Announcement>((rows) => rows.filter((r) => r.id !== id), true)),
  })
}

/** Super admin only (RLS returns nothing to anyone else). */
export function useAuditLog(enabled = true) {
  const q = useInfiniteQuery({
    queryKey: auditKey,
    enabled,
    staleTime: 60_000,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      let r = supabase.from('audit_log').select('id,at,actor_name,action,target_name,details').order('at', { ascending: false }).limit(AUDIT_PAGE)
      if (pageParam) r = r.lt('at', pageParam)
      const { data, error } = await r
      if (error) throw error
      return data as AuditRow[]
    },
    getNextPageParam: (last) => (last.length === AUDIT_PAGE ? last[last.length - 1].at : null),
  })
  const data = useMemo(() => (q.data ? flat(q.data) : undefined), [q.data])
  return { ...q, data }
}

export interface ClientErrorRow { id: number; at: string; last_at: string; user_name: string | null; route: string; message: string; kind: string; hits: number }

/** Super admin: unexpected errors people ran into (item 15). Loaded only when that tab is opened. */
export function useClientErrors(enabled: boolean) {
  const q = useInfiniteQuery({
    queryKey: ['admin', 'client-errors'],
    enabled,
    staleTime: 60_000,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('list_client_errors', { p_before: pageParam })
      if (error) throw error
      return data as ClientErrorRow[]
    },
    getNextPageParam: (last) => (last.length === 50 ? last[last.length - 1].last_at : null),
  })
  const data = useMemo(() => (q.data ? flat(q.data) : undefined), [q.data])
  return { ...q, data }
}
