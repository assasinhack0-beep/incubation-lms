import { useEffect, useRef, useState } from 'react'
import type { Certificate } from '../../lib/types'
import { certRenderer } from '../../lib/certLinks'
import { errorMessage } from '../../lib/errors'
import { cx } from '../ui'

/** The real certificate, drawn by the (lazy) renderer at screen resolution. */
export function CertPreview({ cert, className }: { cert: Certificate; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | string>('loading')
  const key = `${cert.id}:${cert.version}:${cert.revoked_at ?? ''}`
  useEffect(() => {
    let off = false
    setState('loading')
    certRenderer()
      .then((r) => r.renderPreview(ref.current!, cert))
      .then(() => { if (!off) setState('ready') })
      .catch((e) => { if (!off) setState(errorMessage(e)) })
    return () => { off = true }
  }, [key])
  return (
    <div className={cx('relative overflow-hidden rounded-xl shadow-lg ring-1 ring-black/10', className)} style={{ aspectRatio: '297 / 210' }}>
      <canvas ref={ref} data-testid="cert-canvas" aria-label={`Certificate of Completion for ${cert.full_name}`} role="img" className="block h-full w-full" />
      {state === 'loading' && <div className="skeleton absolute inset-0" />}
      {state !== 'loading' && state !== 'ready' && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-rose-300">{state}</p>}
      {cert.revoked_at && (
        <div className="absolute inset-0 grid place-items-center bg-[#F7F3EC]/70">
          <span className="-rotate-12 rounded-lg border-4 border-rose-600 px-6 py-2 text-3xl font-bold tracking-widest text-rose-700">REVOKED</span>
        </div>
      )}
    </div>
  )
}
