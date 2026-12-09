// Incubation LMS — push sender (Supabase Edge Function "push").
//
// The database queues notifications (public.notification_queue) and pokes this
// function. It takes the pending ones, encrypts each for every device of that
// person (Web Push, RFC 8291 + VAPID RFC 8292) and delivers them.
// Single file, no dependencies: paste it into the Supabase dashboard editor.
//
// Needs ONE secret: VAPID_PRIVATE_KEY (Edge Functions → Secrets).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
// Deploy with "Verify JWT" turned OFF: calling it only sends what the database has queued.

const enc = new TextEncoder()
// deno-lint-ignore no-explicit-any
const DenoRT = (globalThis as any).Deno as
  | { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void }
  | undefined
const env = (k: string) => DenoRT?.env.get(k)

export function b64uDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function b64uEncode(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/** RFC 8291 "aes128gcm" encryption of one message for one subscription. */
export async function encryptPayload(
  plaintext: Uint8Array,
  p256dh: string,
  authSecret: string,
  opts: { salt?: Uint8Array; senderKeys?: CryptoKeyPair } = {},
): Promise<Uint8Array> {
  const uaPublic = b64uDecode(p256dh)
  const auth = b64uDecode(authSecret)
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const as = opts.senderKeys ?? (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256))

  const ikm = await hkdf(auth, ecdhSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12)

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const padded = concat(plaintext, new Uint8Array([2])) // single record, last-record delimiter
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded))

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = asPublic.length
  header.set(asPublic, 21)
  return concat(header, cipher)
}

/** Import the VAPID signing key from the public key (raw, base64url) + private scalar d (base64url). */
export async function importVapidKey(publicKey: string, privateD: string): Promise<CryptoKey> {
  const pub = b64uDecode(publicKey)
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('The VAPID public key saved in the app is not valid.')
  const jwk = { kty: 'EC', crv: 'P-256', x: b64uEncode(pub.slice(1, 33)), y: b64uEncode(pub.slice(33, 65)), d: privateD.trim(), ext: true }
  const mismatch = 'VAPID_PRIVATE_KEY does not match the public key saved in the app. Paste the private key that was shown with it, or generate new keys.'
  let key: CryptoKey
  try {
    key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  } catch {
    throw new Error(mismatch)
  }
  // Make sure the secret matches the public key, so a wrong paste gives a clear error.
  const verifyKey = await crypto.subtle.importKey('raw', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  const probe = enc.encode('vapid-check')
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, probe)
  if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifyKey, sig, probe))) {
    throw new Error(mismatch)
  }
  return key
}

/** RFC 8292 VAPID Authorization header value. */
export async function vapidHeader(endpoint: string, key: CryptoKey, publicKey: string, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin
  const header = b64uEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64uEncode(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })))
  const unsigned = `${header}.${claims}`
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned))
  return `vapid t=${unsigned}.${b64uEncode(sig)}, k=${publicKey}`
}

interface Item { id: number; endpoint: string; p256dh: string; auth: string; payload: Record<string, unknown> }
interface Result { id: number; endpoint: string; ok: boolean; gone?: boolean; error?: string }

export async function sendOne(item: Item, key: CryptoKey, publicKey: string, subject: string): Promise<Result> {
  try {
    const body = await encryptPayload(enc.encode(JSON.stringify(item.payload)), item.p256dh, item.auth)
    const res = await fetch(item.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidHeader(item.endpoint, key, publicKey, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'normal',
      },
      body,
    })
    await res.body?.cancel()
    if (res.ok) return { id: item.id, endpoint: item.endpoint, ok: true }
    const gone = res.status === 404 || res.status === 410
    return { id: item.id, endpoint: item.endpoint, ok: false, gone, error: gone ? undefined : `Push service answered ${res.status}` }
  } catch (e) {
    return { id: item.id, endpoint: item.endpoint, ok: false, error: String((e as Error)?.message ?? e).slice(0, 300) }
  }
}

async function rpc(fn: string, args: unknown) {
  const url = env('SUPABASE_URL')!
  const key = env('SUPABASE_SERVICE_ROLE_KEY')!
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!res.ok) throw new Error(`${fn} failed: ${res.status} ${await res.text()}`)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

async function drain() {
  const privateD = env('VAPID_PRIVATE_KEY') ?? ''
  let sent = 0, failed = 0
  for (let round = 0; round < 5; round++) {
    const batch = (await rpc('push_claim', { p_limit: 200 })) as { public_key: string | null; subject: string | null; items: Item[] }
    if (!batch.items.length) break
    let results: Result[]
    try {
      if (!privateD) throw new Error('VAPID_PRIVATE_KEY secret is missing. Add it in Supabase → Edge Functions → Secrets.')
      if (!batch.public_key) throw new Error('No VAPID public key saved in the app (Trainer Settings → Notifications).')
      const key = await importVapidKey(batch.public_key, privateD)
      const subject = batch.subject?.startsWith('mailto:') || batch.subject?.startsWith('https://') ? batch.subject : 'mailto:admin@example.com'
      results = []
      for (let i = 0; i < batch.items.length; i += 20) {
        results.push(...(await Promise.all(batch.items.slice(i, i + 20).map((it) => sendOne(it, key, batch.public_key!, subject)))))
      }
    } catch (e) {
      const error = String((e as Error)?.message ?? e)
      results = batch.items.map((it) => ({ id: it.id, endpoint: it.endpoint, ok: false, error }))
    }
    await rpc('push_report', { p_results: results })
    sent += results.filter((r) => r.ok).length
    failed += results.filter((r) => !r.ok).length
  }
  return { sent, failed }
}

if (typeof DenoRT?.serve === 'function') {
  DenoRT.serve(async (req) => {
    if (req.method !== 'POST') return new Response('Use POST', { status: 405 })
    try {
      return Response.json(await drain())
    } catch (e) {
      console.error(e)
      return Response.json({ error: String((e as Error)?.message ?? e) }, { status: 500 })
    }
  })
}
