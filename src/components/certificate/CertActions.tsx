import { useState } from 'react'
import { toast } from 'sonner'
import { Download, ExternalLink, FileImage, Link2 } from 'lucide-react'
import type { Certificate } from '../../lib/types'
import { certRenderer, linkedInUrl, verifyLink } from '../../lib/certLinks'
import { errorMessage } from '../../lib/errors'
import { cx } from '../ui'
import { Busy } from '../Busy'

/** Download PDF / PNG, add to LinkedIn, copy the verify link. */
export function CertActions({ cert, compact, linkedIn = true }: { cert: Certificate; compact?: boolean; linkedIn?: boolean }) {
  const [busy, setBusy] = useState<'pdf' | 'png' | null>(null)
  const run = async (kind: 'pdf' | 'png') => {
    setBusy(kind)
    try {
      const r = await certRenderer()
      await (kind === 'pdf' ? r.downloadPdf(cert) : r.downloadPng(cert))
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(verifyLink(cert.id)); toast.success('Verify link copied') } catch { toast.error('Could not copy. The link is ' + verifyLink(cert.id)) }
  }
  const btn = compact ? 'btn-ghost px-2.5 py-1.5 text-xs' : 'btn-ghost'
  return (
    <div className="flex flex-wrap gap-2">
      <button className={cx(compact ? btn : 'btn-primary')} onClick={() => run('pdf')} disabled={!!busy} data-testid="cert-pdf">
        <Busy busy={busy === 'pdf'} text="PDF…" icon={<Download size={compact ? 13 : 16} />}>PDF</Busy></button>
      <button className={btn} onClick={() => run('png')} disabled={!!busy} data-testid="cert-png">
        <Busy busy={busy === 'png'} text="PNG…" icon={<FileImage size={compact ? 13 : 16} />}>PNG</Busy></button>
      {linkedIn && !cert.revoked_at && (
        <a className={btn} href={linkedInUrl(cert)} target="_blank" rel="noopener noreferrer" data-testid="cert-linkedin">
          <ExternalLink size={compact ? 13 : 16} /> Add to LinkedIn
        </a>
      )}
      {!compact && <button className={btn} onClick={copy}><Link2 size={16} /> Copy verify link</button>}
    </div>
  )
}
