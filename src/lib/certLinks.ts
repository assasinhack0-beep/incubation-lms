import type { Certificate } from './types'

/** Lazy entry for the renderer (pdf-lib, fonts, QR): only fetched when a certificate is shown. */
export const certRenderer = () => import('../certificate')

export const verifyLink = (id: string) => `${location.origin}/verify/${id}`

/** LinkedIn "Add licence or certification" form, pre-filled. */
export function linkedInUrl(c: Certificate) {
  const d = new Date(`${c.completed_on}T12:00:00Z`)
  const q = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: `${c.track_title} - Certificate of Completion`,
    organizationName: c.org.name,
    issueYear: String(d.getUTCFullYear()),
    issueMonth: String(d.getUTCMonth() + 1),
    certUrl: verifyLink(c.id),
    certId: c.id,
  })
  return `https://www.linkedin.com/profile/add?${q}`
}

export const longDate = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** A timestamp as a Pakistan-time calendar date, written out (certificate dates are Pakistan dates). */
export const longPkDate = (ts: string) => longDate(new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }))
