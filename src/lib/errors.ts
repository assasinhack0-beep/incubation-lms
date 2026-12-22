/* Item 15: people never see raw Postgres, Supabase or JavaScript errors. Every error the app shows goes
   through explain(), which turns it into a plain sentence with what to do next. Errors nobody planned for
   get a generic message and are reported (page + message only) for the super admin's Audit log. */

export type ErrorKind =
  | 'offline' | 'session' | 'permission' | 'rate' | 'closed' | 'invalid' | 'missing' | 'conflict' | 'busy' | 'update' | 'said' | 'unknown'

export interface Explained {
  kind: ErrorKind
  message: string
  /** Safe to try the same read again automatically (never used for writes). */
  retryable: boolean
}

/** An error whose message was written for people and can be shown as it is. */
export class HumanError extends Error {}

/** One message for a wrong email, unknown username or wrong password: never says which. */
export const WRONG_LOGIN = 'Wrong email, username or password.'

const GENERIC = 'Something went wrong on our side. Try again, and if it keeps happening tell your trainer.'

const say = (kind: ErrorKind, message: string, retryable = false): Explained => ({ kind, message, retryable })

interface Raw { message?: string; code?: string; status?: number; name?: string; error_description?: string }

export function explain(e: unknown): Explained {
  if (!e) return say('unknown', GENERIC)
  if (typeof e === 'string') return say('said', e)
  if (e instanceof HumanError) return say('said', e.message)
  const r = e as Raw
  const msg = String(r.message ?? r.error_description ?? '')
  const code = String(r.code ?? '')
  const status = Number(r.status ?? 0)

  if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i.test(msg))
    return say('update', 'A new version of the app is ready. Reload the page to continue.')
  if (/Failed to fetch|NetworkError|Load failed|Network request failed|fetch failed|ERR_INTERNET|AuthRetryableFetchError/i.test(msg) || r.name === 'AuthRetryableFetchError'
    || (typeof navigator !== 'undefined' && navigator.onLine === false && !code))
    return say('offline', "You're offline or the connection dropped. Check your internet; we'll try again when you're back.", true)

  // Session ended (token expired or revoked, signed out on another device).
  if (/^PGRST30[1-3]$/.test(code) || /JWT expired|invalid JWT|JWSError|Invalid Refresh Token|Refresh Token Not Found|Auth session missing/i.test(msg)
    || code === 'refresh_token_not_found' || code === 'session_not_found' || msg === 'Not signed in.')
    return say('session', 'Your session has ended. Please sign in again; you will come back to this page.')

  if (code === 'P0429' || status === 429 || /too many requests|rate limit|over_request_rate_limit|over_email_send_rate_limit/i.test(msg))
    return say('rate', 'Too many tries. Wait a minute, then try again.')

  if (/Invalid login credentials/i.test(msg)) return say('said', WRONG_LOGIN)
  if (/Email not confirmed/i.test(msg)) return say('said', 'This account is not confirmed yet. Ask your trainer.')
  if (/Invalid TOTP|otp_expired|mfa_verification_failed|Invalid MFA/i.test(msg)) return say('said', 'That code is not right or has expired. Enter the newest code from your app.')

  // Messages our database functions raise are written for people (raise exception … in the migrations).
  if (code === 'P0001' || (code === '42501' && /^(You|Only|Your) /.test(msg))) {
    const opens = /^Attendance opens at (.+?)\.$/.exec(msg)
    if (opens) return say('closed', `Attendance opens at ${opens[1]} for your batch. Come back then.`)
    if (/^Attendance closed at|no class today|on approved leave today/.test(msg)) return say('closed', msg)
    if (/^(You do not have permission|Only |You cannot view)/.test(msg)) return say('permission', `${msg} Ask your trainer if you think you should have access.`)
    return say('said', msg)
  }

  if (code === '42501' || status === 403 || /permission denied|row-level security|not allowed|Unauthorized/i.test(msg))
    return say('permission', "You don't have access to this. Ask your trainer if you think you should.")
  if (code === 'PGRST116' || status === 404 || /not found/i.test(msg))
    return say('missing', "We couldn't find that. It may have been moved or removed; refresh and try again.")
  if (code === '23505' || /already exists|duplicate key/i.test(msg)) return say('conflict', 'That already exists.')
  if (code === '23503') return say('conflict', 'This is still linked to other records, so it cannot be changed or removed.')
  if (/^(23502|23514|22P02|22001|22003|22007|22008)$/.test(code))
    return say('invalid', "Some details aren't valid. Check the form and try again.")
  if (/Payload too large|exceeded the maximum allowed size|entity too large/i.test(msg)) return say('invalid', 'That file is too big. Pick a smaller one.')
  if (code === '57014' || (status >= 500 && status < 600) || /timeout|timed out|Service Unavailable|Bad Gateway|upstream/i.test(msg))
    return say('busy', 'The server is busy right now. Try again in a moment.', true)

  return say('unknown', GENERIC)
}

/** Text for a toast or a form message. Unknown errors are reported once (see report()). */
export function errorMessage(e: unknown): string {
  const x = explain(e)
  if (x.kind === 'unknown') report(e)
  return x.message
}

/* ------------------------------------------------------------------ reporting */

const sent = new Set<string>()
let sentCount = 0

/** Strip ids and query strings from a path so reports group well and carry nothing personal. */
export function routeLabel(path = typeof location !== 'undefined' ? location.pathname : '') {
  return path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id').slice(0, 120)
}

function rawText(e: unknown) {
  if (typeof e === 'string') return e
  const r = (e ?? {}) as Raw & { details?: string }
  return [r.name && r.name !== 'Error' ? r.name : '', r.code ? `[${r.code}]` : '', r.message ?? String(e)].filter(Boolean).join(' ').slice(0, 300)
}

/** Send an unexpected error to the super admin's log. Best effort, at most 10 distinct per page load. */
export function report(e: unknown, kind: 'error' | 'crash' | 'request' = 'error') {
  const message = rawText(e)
  const route = routeLabel()
  const key = `${route}|${message}`
  if (sent.has(key) || sentCount >= 10 || (typeof navigator !== 'undefined' && navigator.onLine === false)) return
  sent.add(key)
  sentCount++
  void import('./supabase').then(({ supabase }) =>
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return
      return supabase.rpc('log_client_error', { p_route: route, p_message: message, p_kind: kind })
    }),
  ).catch(() => {})
}

/** Global handler for failed requests (QueryCache/MutationCache) and crashes. */
export function onAppError(e: unknown, kind: 'error' | 'crash' | 'request' = 'error') {
  const x = explain(e)
  if (x.kind === 'session') void import('./supabase').then(({ supabase }) => supabase.auth.signOut({ scope: 'local' }))
  else if (x.kind === 'unknown') report(e, kind)
}

/** A failed read that a page cannot work without; thrown during render so the nearest ErrorBoundary shows it. */
export class LoadFailed extends Error {
  failure: unknown
  constructor(failure: unknown) { super('load failed'); this.failure = failure }
}

/** Call in a page with its essential queries' error: when one failed and there is nothing to show, the
 *  page is replaced by a friendly "Try again / Go home" screen instead of a spinner or a half-empty page. */
export function throwIfFailed(error: unknown, hasData = false) {
  if (error && !hasData) throw new LoadFailed(error)
}
