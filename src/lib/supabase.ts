import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { networkFailed, setHealthProbe } from './online'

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
  try {
    return await fetch(input, { ...init, headers })
  } catch (e) {
    if ((e as Error).name !== 'AbortError') networkFailed()
    throw e
  }
}

// While offline, this checks every few seconds whether the server answers again (no data, ~100 bytes).
setHealthProbe(() => fetch(new URL('auth/v1/health', base).href, { headers: { apikey: apiKey }, cache: 'no-store' }).then((r) => r.ok || r.status < 500, () => false))

// retry: false: postgrest-js would retry reads by itself (up to 3 times, 1-4 s apart) inside every retry
// of TanStack Query, multiplying requests (egress) and hiding a dropped connection for seconds.
// Retries are decided in one place instead (main.tsx: reads only, with backoff, when a retry can help).
const rest = new PostgrestClient(new URL('rest/v1', base).href, { fetch: authFetch, retry: false })

/** Base URL and public key, for the few calls that are not database or auth (the login function). */
export const apiBase = base.href.replace(/\/$/, '')
export const publicKey = apiKey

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

/** Friendly error text; see lib/errors.ts. */
export { errorMessage } from './errors'
