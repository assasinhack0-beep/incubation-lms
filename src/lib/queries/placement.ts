import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import { syncCatalog } from '../aiCatalog'
import { qk } from './keys'

export interface SetLevelVars { studentId: string; level: number; skip: string[]; reset: boolean; catalogHash: string | null | undefined }

/** admin_set_level. The server needs the task list, so it is synced first (normally a no-op hash check). */
export function useSetLevel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ studentId, level, skip, reset, catalogHash }: SetLevelVars) => {
      await syncCatalog(catalogHash)
      const { data, error } = await supabase.rpc('admin_set_level', { p_student: studentId, p_level: level, p_skip: skip, p_reset_submitted: reset })
      if (error) throw error
      return data as { level: number; completed: number; taken_back: number; back_to_review: number; reset: number }
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: qk.progress(v.studentId) })
      qc.invalidateQueries({ queryKey: qk.overview })
      qc.invalidateQueries({ queryKey: qk.queue })
      qc.invalidateQueries({ queryKey: ['report'] })
    },
  })
}
