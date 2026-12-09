import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configMissing = !url || !key

export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})

/** Turn Supabase/Postgres errors into short, human messages. */
export function errorMessage(e: unknown): string {
  if (!e) return 'Something went wrong.'
  if (typeof e === 'string') return e
  const m = (e as { message?: string }).message ?? 'Something went wrong.'
  if (m.includes('Invalid login credentials')) return 'Wrong email or password.'
  if (m.includes('Failed to fetch')) return 'Network problem. Check your internet and try again.'
  return m
}
