import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { AppSettings, PushStatus } from '../types'
import { qk } from './keys'

/** Staff-only app settings and push delivery status. */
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
