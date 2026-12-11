/**
 * The portal's public address, for links that leave the app: certificate QR codes and verify links,
 * LinkedIn certificate URLs and the login details shared with new people.
 *
 * 1. VITE_PUBLIC_URL, if set at build time (set it in Vercel if the domain ever changes).
 * 2. Otherwise the address the app is open on, so a new custom domain works without a rebuild,
 *    except Vercel / Netlify project addresses, which fall back to the custom domain so a certificate
 *    printed from an old link still points at the real one.
 */
export const DEFAULT_PUBLIC_URL = 'https://lms.brandwings.online'

const strip = (u: string) => u.trim().replace(/\/+$/, '')

export function publicOrigin(): string {
  const env = strip(String(import.meta.env.VITE_PUBLIC_URL ?? ''))
  if (/^https?:\/\/[^/]+$/.test(env)) return env
  if (typeof location === 'undefined') return DEFAULT_PUBLIC_URL
  if (/\.(vercel\.app|netlify\.app)$/.test(location.hostname)) return DEFAULT_PUBLIC_URL
  return location.origin
}

export const verifyLink = (id: string) => `${publicOrigin()}/verify/${encodeURIComponent(id)}`
