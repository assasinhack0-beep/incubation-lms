import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { WatchReport } from '../types'
import { fromBoot } from './boot'

const missing = (code?: string) => code === 'PGRST202' || code === '42883'

/** My latest student-watch report (≈150 bytes a flagged student). null: no report yet. Errors when the SQL is not run. */
export function useMyWatch(enabled = true) {
  return useQuery({
    queryKey: ['watch'],
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
    // While the AI is still writing the summary, look again in a few seconds.
    refetchInterval: (q) => (q.state.data && (q.state.data.status === 'queued' || q.state.data.status === 'running') ? 5000 : false),
    queryFn: async () => {
      const b = await fromBoot<WatchReport | null>('watch')
      if (b !== undefined) return b
      const { data, error } = await supabase.rpc('my_watch')
      if (missing(error?.code)) throw new Error('watch-sql-missing')
      if (error) throw error
      return (data ?? null) as WatchReport | null
    },
  })
}

export function useWatchRefresh() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('watch_refresh')
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watch'] }),
  })
}
