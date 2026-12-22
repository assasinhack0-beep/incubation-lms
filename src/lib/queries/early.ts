import { useQuery } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { EarlyLeaver } from '../types'
import { monthStart, pkDay } from '../attendance'
import { fromBoot } from './boot'

/** This month's "Leaves early" list (4+ early time-outs), scoped like the late comers. */
export function useEarlyLeavers(enabled = true) {
  const month = monthStart(pkDay())
  return useQuery({
    queryKey: ['early-leavers', month],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const b = await fromBoot<EarlyLeaver[]>('early')
      if (b) return b
      const { data, error } = await supabase.rpc('early_leavers', { p_month: month })
      if (error) {
        if (error.code === 'PGRST202') return [] as EarlyLeaver[] // time-out SQL not run yet
        throw error
      }
      return data as EarlyLeaver[]
    },
  })
}

export function useIsEarlyLeaver() {
  const q = useEarlyLeavers()
  return (id: string | undefined) => !!id && !!q.data?.some((x) => x.student_id === id)
}
