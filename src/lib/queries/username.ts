import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { supabase } from '../supabase'

export interface UsernameCheck { valid: boolean; available: boolean; suggestion: string | null }

/** Live "available / taken" check plus a suggestion from the name (one small request, debounced by the caller). */
export function useUsernameCheck(username: string, name: string, userId?: string) {
  return useQuery({
    queryKey: ['username-check', username, name, userId ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('username_check', { p_username: username || null, p_name: name || null, p_user: userId ?? null })
      if (error) throw error
      return data as UsernameCheck
    },
    enabled: !!(username || name),
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  })
}
