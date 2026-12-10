import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { AppSettings, Batch, BatchSchedule, PushStatus } from '../types'
import { qk } from './keys'
import { HumanError } from '../errors'

// One small staff-only row; '*' keeps the page working whichever migrations have run.
const SETTINGS_COLS = '*'

/** Staff-only app settings and push delivery status. */
export function useAdminSettings() {
  return useQuery({
    queryKey: qk.settings,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('app_settings')
        .select(SETTINGS_COLS)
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
        .select(SETTINGS_COLS)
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

export interface BatchScheduleRow extends BatchSchedule { batch: Batch }

/** Per-batch class times. null = the batch-schedules SQL has not been run yet (the old shared window applies). */
export function useBatchSchedules() {
  return useQuery({
    queryKey: ['admin', 'schedules'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('batch_schedules').select('batch,att_days,att_start,att_end,att_late_after,remind_1,remind_2').order('batch')
      if (error?.code === '42P01' || error?.code === 'PGRST205') return null
      if (error) throw error
      return data as BatchScheduleRow[]
    },
  })
}

export function useSaveSchedule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ batch, ...patch }: BatchScheduleRow) => {
      const { data, error } = await supabase.from('batch_schedules').update(patch).eq('batch', batch).select('batch')
      if (error) throw error
      if (!data?.length) throw new HumanError('You can only change the times of your own batch.')
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'schedules'] })
      qc.invalidateQueries({ queryKey: qk.config })
    },
  })
}
