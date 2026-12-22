import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { InboxAnnouncement } from '../types'
import { fromBoot } from './boot'

export const inboxKey = ['announcements', 'inbox'] as const

/** Announcements addressed to me, last 30 days (at most 30), with read state. One request. */
export function useMyAnnouncements(enabled = true) {
  return useQuery({
    queryKey: inboxKey,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const b = await fromBoot<InboxAnnouncement[]>('announcements')
      if (b) return b
      const { data, error } = await supabase.rpc('my_announcements')
      if (error) throw error
      return (data ?? []) as InboxAnnouncement[]
    },
  })
}

export function useMarkAnnouncementsRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.rpc('mark_announcements_read', { p_ids: ids })
      if (error) throw error
      return ids
    },
    onMutate: (ids) => qc.setQueryData<InboxAnnouncement[]>(inboxKey, (rows) => rows?.map((r) => (ids.includes(r.id) ? { ...r, is_read: true } : r))),
  })
}

/** "Read by X of Y" for the announcements on screen: one request per page of the Sent list. */
export function useAnnouncementReadCounts(ids: string[]) {
  return useQuery({
    queryKey: ['announcements', 'reads', ids],
    enabled: ids.length > 0,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('announcement_read_counts', { p_ids: ids })
      if (error) throw error
      return new Map(((data ?? []) as { id: string; reach: number; reads: number }[]).map((r) => [r.id, r]))
    },
  })
}
