import { apiBase, publicKey, supabase } from './supabase'
import { HumanError, WRONG_LOGIN } from './errors'

/** What the sign-in field accepts besides an email: the username rules from the database. */
export const USERNAME_RE = /^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$/

/**
 * Item 19: sign in with a username. The "login" Edge Function finds the account on the server and
 * returns session tokens; the email is never sent to the browser. Same message for an unknown
 * username and a wrong password. Two-step sign-in follows as usual (the session is aal1).
 */
export async function signInWithUsername(username: string, password: string) {
  const res = await fetch(`${apiBase}/functions/v1/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: publicKey, Authorization: `Bearer ${publicKey}` },
    body: JSON.stringify({ username: username.trim().toLowerCase(), password }),
  })
  const body = await res.json().catch(() => ({})) as { access_token?: string; refresh_token?: string; error?: string }
  if (res.status === 429) throw Object.assign(new Error('rate limit'), { status: 429 })
  if (res.status === 400) throw new HumanError(WRONG_LOGIN)
  if (!res.ok || !body.access_token || !body.refresh_token) throw new HumanError('Signing in with a username is not available right now. Try your email, or try again in a minute.')
  const { error } = await supabase.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token })
  if (error) throw error
}
