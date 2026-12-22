import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiBase, publicKey, supabase } from './supabase'
import { HumanError } from './errors'
import type { TrackId } from '../content'
import type { Batch } from './types'
import { fromBoot } from './queries/boot'

/* Item 22: students create their own account while the super admin has sign-up turned on.
   Everything goes through the "signup" Edge Function, which checks it all again on the server. */

export interface SignupStatus { open: boolean; tracks?: TrackId[] }
/** Item 23: one join code per batch; the code decides the batch. */
export interface SignupSettings { open: boolean; approval: boolean; tracks: TrackId[]; boys_open: boolean; boys_code: string; girls_open: boolean; girls_code: string }
export interface PendingSignup { id: string; full_name: string; username: string; email: string | null; track_id: TrackId; batch: Batch; created_at: string }

export const CLOSED = 'Sign-up is closed, or the join code is wrong. Check the code with your trainer.'

/** Uppercase, lowercase, a digit, 8+ characters (the server checks the same and more). */
export function passwordRules(pw: string) {
  return [
    { ok: pw.length >= 8, text: 'At least 8 characters' },
    { ok: /[A-Z]/.test(pw), text: 'An uppercase letter' },
    { ok: /[a-z]/.test(pw), text: 'A lowercase letter' },
    { ok: /[0-9]/.test(pw), text: 'A number' },
  ]
}

/** Public: is sign-up on, is a code needed, and what the form offers. */
export function useSignupStatus() {
  return useQuery({
    queryKey: ['signup-status'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('signup_status')
      if (error) return { open: false } as SignupStatus // migration not run yet, or offline: no link
      return data as SignupStatus
    },
    staleTime: 60_000,
  })
}

async function call(body: Record<string, unknown>) {
  const res = await fetch(`${apiBase}/functions/v1/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: publicKey, Authorization: `Bearer ${publicKey}` },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({})) as Record<string, unknown>
  if (res.status === 429) throw Object.assign(new Error('rate limit'), { status: 429 })
  if (res.status === 403) throw new HumanError(CLOSED)
  if (res.status === 400) throw new HumanError(String(data.message ?? 'Please check the form.'))
  if (!res.ok) throw new HumanError('Creating accounts is not available right now. Try again in a minute.')
  return data
}

export function useSignupUsername(code: string, username: string, name: string, enabled: boolean) {
  return useQuery({
    queryKey: ['signup-username', code, username, name],
    queryFn: () => call({ action: 'check', code, username, name }) as Promise<{ valid: boolean; available: boolean; suggestion: string | null }>,
    enabled: enabled && !!(username || name),
    staleTime: 15_000,
    retry: false,
    placeholderData: keepPreviousData,
  })
}

export interface SignupForm { code: string; full_name: string; username: string; password: string; email: string; track: TrackId }

/** Make the account and sign in. Returns false when the account exists but signing in has to be done by hand. */
export async function createAccount(f: SignupForm): Promise<boolean> {
  const data = await call({ action: 'create', ...f, email: f.email.trim() || null })
  if (typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string') return false
  const { error } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
  if (error) throw error
  return true
}

// ---------- staff side ----------
const rpc = async <T,>(fn: string, args?: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export function useSignupSettings(enabled: boolean) {
  return useQuery({ queryKey: ['signup-settings'], queryFn: () => rpc<SignupSettings>('signup_settings_get'), enabled })
}

export function useSaveSignupSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: Partial<SignupSettings>) => rpc<SignupSettings>('signup_settings_save', { p }),
    onSuccess: (s) => { qc.setQueryData(['signup-settings'], s); qc.invalidateQueries({ queryKey: ['signup-status'] }) },
  })
}

export function usePendingSignups(enabled: boolean) {
  return useQuery({ queryKey: ['signups-pending'], queryFn: async () => (await fromBoot<PendingSignup[]>('signups')) ?? rpc<PendingSignup[]>('signup_pending'), enabled, refetchInterval: 60_000 })
}

export interface Decision { id: string; approve: boolean; full_name?: string; username?: string; track?: TrackId; batch?: Batch }

export function useDecideSignup() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (d: Decision) => rpc<null>('signup_decide', {
      p_user: d.id, p_approve: d.approve, p_full_name: d.full_name ?? null, p_username: d.username ?? null, p_track: d.track ?? null, p_batch: d.batch ?? null,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['signups-pending'] }); qc.invalidateQueries({ queryKey: ['admin', 'overview'] }) },
  })
}
