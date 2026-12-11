// Incubation LMS — sign in with a username (Supabase Edge Function "login").
//
// The sign-in page sends { username, password } here when there is no "@" in what was typed.
// This function looks the account up on the server (login_lookup, service role), signs in with
// the password through Supabase Auth, and returns the session tokens. The email is never sent back,
// so nobody can turn a username into an email address.
//
// * One answer for "no such username" and "wrong password" (and both take at least the same time).
// * Failed attempts are limited per IP (stored only as a hash) and per username in the database.
// * Two-step sign-in still applies: the tokens are aal1; the app asks for the code as with email.
// Single file, no dependencies: paste it into the Supabase dashboard editor.
// Needs no secrets: SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Deploy with "Verify JWT" turned OFF: people call it before they are signed in.

// deno-lint-ignore no-explicit-any
const DenoRT = (globalThis as any).Deno as
  | { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void }
  | undefined
const env = (k: string) => DenoRT?.env.get(k) ?? ''

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const MIN_FAIL_MS = 800 // every failed answer takes at least this long, found or not
const USERNAME = /^[a-z0-9._]{3,30}$/

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40)
}

function clientIp(req: Request): string {
  const h = req.headers
  return h.get('cf-connecting-ip') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!r.ok) throw new Error(`${fn} ${r.status}`)
  return r.status === 204 ? null : r.json()
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method' })
  const started = Date.now()
  const fail = async (status: number, error: string) => {
    const wait = MIN_FAIL_MS - (Date.now() - started)
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    return json(status, { error })
  }

  let body: { username?: unknown; password?: unknown }
  try { body = await req.json() } catch { return fail(400, 'invalid_credentials') }
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  if (!USERNAME.test(username) || !password || password.length > 200) return fail(400, 'invalid_credentials')

  const ip = await sha256(clientIp(req))
  try {
    const found = await rpc('login_lookup', { p_username: username, p_ip: ip }) as { limited: boolean; email?: string | null }
    if (found.limited) return fail(429, 'rate_limited')

    let session: Record<string, unknown> | null = null
    if (found.email) {
      const anon = env('SUPABASE_ANON_KEY') || req.headers.get('apikey') || ''
      const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: anon, 'Content-Type': 'application/json', 'X-Forwarded-For': clientIp(req) },
        body: JSON.stringify({ email: found.email, password }),
      })
      if (r.status === 429) return fail(429, 'rate_limited')
      if (r.ok) session = await r.json()
    }
    await rpc('login_result', { p_username: username, p_ip: ip, p_ok: !!session })
    if (!session) return fail(400, 'invalid_credentials')
    return json(200, { access_token: session.access_token, refresh_token: session.refresh_token })
  } catch (e) {
    console.error('login failed', e)
    return fail(500, 'server')
  }
}

DenoRT?.serve(handle)
