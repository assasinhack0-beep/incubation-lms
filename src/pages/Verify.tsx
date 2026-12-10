import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { CheckCircle2, SearchX, ShieldX } from 'lucide-react'
import { checkCertificate } from '../lib/queries/certificates'
import { longDate } from '../lib/certLinks'
import { useTitle } from '../lib/useTitle'
import { errorMessage } from '../lib/errors'
import { Spinner, cx } from '../components/ui'

/** Public: /verify/<id>. Shows only name, field, dates and Valid / Revoked. Works signed out. */
export default function Verify() {
  const id = (useParams()['*'] ?? location.pathname.split('/verify/')[1] ?? '').split('/')[0].toUpperCase()
  useTitle('Verify certificate')
  const q = useQuery({ queryKey: ['verify', id], queryFn: () => checkCertificate(id), staleTime: 60_000, retry: 1 })
  const r = q.data
  return (
    <main className="grid min-h-full place-items-center p-6">
      <div className="card w-full max-w-md overflow-hidden p-0" data-testid="verify">
        <div className="ajrak flex items-center gap-3 border-b border-white/10 px-6 py-4">
          <img src="/favicon.svg?v=2" alt="" width={32} height={32} className="rounded-lg" />
          <div>
            <p className="font-mono text-[11px] tracking-widest text-ink-400 uppercase">Certificate check</p>
            <p className="font-mono text-sm text-ink-200">{id || 'No ID'}</p>
          </div>
        </div>
        <div className="px-6 py-6">
          {q.isLoading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : q.error ? (
            <p className="text-sm text-rose-300">{errorMessage(q.error)}</p>
          ) : !r || r.status === 'not_found' ? (
            <div className="text-center">
              <SearchX size={40} className="mx-auto text-ink-400" />
              <h1 className="mt-3 text-xl font-semibold">No certificate with this ID</h1>
              <p className="mt-2 text-sm text-ink-300">Check the ID on the certificate (it looks like IC-XXXXX-XXXXX) and try again.</p>
            </div>
          ) : (
            <>
              <div className={cx('flex items-center gap-2 rounded-xl px-4 py-3 font-semibold', r.status === 'valid' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300')} data-testid="verify-status">
                {r.status === 'valid' ? <CheckCircle2 size={20} /> : <ShieldX size={20} />}
                {r.status === 'valid' ? 'Valid certificate' : `Revoked${r.revoked_on ? ` on ${longDate(r.revoked_on)}` : ''}`}
              </div>
              <dl className="mt-5 space-y-3 text-sm">
                {([['Name', r.name], ['Programme', r.track], ['Issued by', r.org], ['Started', r.started_on && longDate(r.started_on)],
                   ['Completed', r.completed_on && longDate(r.completed_on)]] as const).map(([k, v]) => v && (
                  <div key={k} className="flex justify-between gap-4 border-b border-white/[0.06] pb-2">
                    <dt className="text-ink-400">{k}</dt><dd className="text-right font-medium text-white">{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      </div>
    </main>
  )
}
