// Incubation LMS — students create their own account (Supabase Edge Function "signup", item 22).
//
// Supabase Auth public sign-ups stay OFF. This function makes the account with the service role through
// two database functions that check everything again on the server (signup_check / signup_create):
// sign-up turned on, join code, username and password rules, field and batch offered, limits per IP and
// overall. The IP is only ever stored as a hash. No email is sent; without an email the account gets the
// internal placeholder address from item 19, which never leaves the server.
//
//   POST { action: 'check', code, username, name }  -> { valid, available, suggestion }   (live username check)
//   POST { action: 'create', code, full_name, username, password, email?, track, batch }
//        -> { access_token, refresh_token, pending }   (the new student is signed in right away)
//   Errors: 403 { error: 'closed' } (sign-up off or wrong code: one answer for both), 429 { error: 'rate_limited' },
//           400 { error: 'invalid', message } (a field to fix), 500 { error: 'server' }.
//
// Single file, no dependencies: paste it into the Supabase dashboard editor.
// Needs no secrets: SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Deploy with "Verify JWT" turned OFF: people call it before they have an account.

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
const MIN_CREATE_MS = 800 // every refused "create" takes at least this long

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
  return r.json()
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

function answer(res: Record<string, unknown>): Response | null {
  if (res.error === 'rate_limited') return json(429, { error: 'rate_limited' })
  if (res.error === 'closed') return json(403, { error: 'closed' })
  if (res.error) return json(400, { error: 'invalid', message: String(res.message ?? 'Please check the form.') })
  return null
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'method' })
  const started = Date.now()
  const padded = async (r: Response) => {
    const wait = MIN_CREATE_MS - (Date.now() - started)
    if (wait > 0) await new Promise((ok) => setTimeout(ok, wait))
    return r
  }

  let b: Record<string, unknown>
  try {
    const text = await req.text()
    if (text.length > 4000) return json(400, { error: 'invalid', message: 'Too much data.' })
    b = JSON.parse(text)
  } catch { return json(400, { error: 'invalid', message: 'Please check the form.' }) }
  const ip = await sha256(clientIp(req))
  const code = str(b.code, 40)

  try {
    if (b.action === 'check') {
      const res = await rpc('signup_check', { p_ip: ip, p_code: code, p_username: str(b.username, 64), p_name: str(b.name, 100) })
      return answer(res) ?? json(200, { valid: !!res.valid, available: !!res.available, suggestion: res.suggestion ?? null })
    }
    if (b.action !== 'create') return json(400, { error: 'invalid', message: 'Unknown action.' })

    const password = str(b.password, 200)
    const res = await rpc('signup_create', {
      p_ip: ip, p_code: code, p_full_name: str(b.full_name, 100), p_username: str(b.username, 64), p_password: password,
      p_email: str(b.email, 200) || null, p_track: str(b.track, 30) || null, p_batch: str(b.batch, 10) || null,
    })
    const refused = answer(res)
    if (refused) return padded(refused)

    // Sign the new student in (password grant with the address only this server knows).
    const anon = env('SUPABASE_ANON_KEY') || req.headers.get('apikey') || ''
    const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anon, 'Content-Type': 'application/json', 'X-Forwarded-For': clientIp(req) },
      body: JSON.stringify({ email: res.email, password }),
    })
    if (!r.ok) return json(200, { created: true, pending: !!res.pending }) // account exists; the page asks them to sign in
    const s = await r.json()
    return json(200, { created: true, pending: !!res.pending, access_token: s.access_token, refresh_token: s.refresh_token })
  } catch (e) {
    console.error('signup failed', e)
    return json(500, { error: 'server' })
  }
}

DenoRT?.serve(handle)
