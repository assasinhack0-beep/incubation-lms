import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configMissing = !url || !key

/* A slim client: auth + database only. `@supabase/supabase-js` would also ship realtime and storage
   (~145 KB unminified) on every page load; this app uses neither on first paint (storage is loaded on
   demand for photos, see storage() below). Same URLs, headers and session key as createClient, so
   signed-in users stay signed in. */
const base = new URL(url ?? 'http://localhost')
const apiKey = key ?? 'missing'

const auth = new AuthClient({
  url: new URL('auth/v1', base).href,
  headers: { Authorization: `Bearer ${apiKey}`, apikey: apiKey },
  storageKey: `sb-${base.hostname.split('.')[0]}-auth-token`,
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: false,
})

/** fetch that sends the signed-in user's JWT (or the anon key when signed out). */
const authFetch: typeof fetch = async (input, init) => {
  const { data } = await auth.getSession()
  const headers = new Headers(init?.headers)
  if (!headers.has('apikey')) headers.set('apikey', apiKey)
  if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${data.session?.access_token ?? apiKey}`)
  return fetch(input, { ...init, headers })
}

const rest = new PostgrestClient(new URL('rest/v1', base).href, { fetch: authFetch })

export const supabase = {
  auth,
  from: rest.from.bind(rest),
  rpc: rest.rpc.bind(rest),
}

/** Storage client, downloaded the first time a photo is needed. */
let storageP: Promise<import('@supabase/storage-js').StorageClient> | null = null
export function storage() {
  storageP ??= import('@supabase/storage-js').then(({ StorageClient }) => new StorageClient(new URL('storage/v1', base).href, {}, authFetch))
  return storageP
}

/** Turn Supabase/Postgres errors into short, human messages. */
export function errorMessage(e: unknown): string {
  if (!e) return 'Something went wrong.'
  if (typeof e === 'string') return e
  const m = (e as { message?: string }).message ?? 'Something went wrong.'
  if (m.includes('Invalid login credentials')) return 'Wrong email or password.'
  if (m.includes('Failed to fetch')) return 'Network problem. Check your internet and try again.'
  return m
}
