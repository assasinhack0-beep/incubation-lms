import { Eye, RefreshCw, ShieldX } from 'lucide-react'
import { TrackBadge, cx } from '../../../components/ui'
import type { TrackId } from '../../../content'
import type { Certificate } from '../../../lib/types'
import { longPkDate } from '../../../lib/certLinks'
import { useCan } from '../../../lib/perms'

export type CertAction = 'view' | 'reissue' | 'revoke'

export function IssuedList({ certs, nameNow, onOpen }: { certs: Certificate[]; nameNow: Map<string, string>; onOpen: (c: Certificate, a: CertAction) => void }) {
  const { can } = useCan()
  const edit = can('certificates')
  return (
    <ul className="card divide-y divide-white/[0.06]" data-testid="cert-issued">
      {certs.map((c) => {
        const now = c.student_id ? nameNow.get(c.student_id) : undefined
        const renamed = !c.revoked_at && now && now !== c.full_name
        return (
          <li key={c.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{c.full_name}</p>
              <p className="text-xs text-ink-400">
                <span className="font-mono">{c.id}</span> · issued {longPkDate(c.issued_at)}{c.issued_by_name ? ` by ${c.issued_by_name}` : ' automatically'}
                {c.version > 1 && ` · re-issued ${c.version - 1}×`}
              </p>
              {renamed && <p className="mt-0.5 text-xs text-amber-300">Name on the profile is now “{now}”. Re-issue to update it.</p>}
              {c.revoked_at && <p className="mt-0.5 text-xs text-rose-300">Revoked {longPkDate(c.revoked_at)}: {c.revoke_reason}</p>}
            </div>
            <TrackBadge id={c.track_id as TrackId} />
            <span className={cx('chip', c.revoked_at ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-300')}>{c.revoked_at ? 'Revoked' : 'Valid'}</span>
            <div className="flex gap-1">
              <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => onOpen(c, 'view')}><Eye size={13} /> Open</button>
              {edit && !c.revoked_at && <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => onOpen(c, 'reissue')}><RefreshCw size={13} /> Re-issue</button>}
              {edit && !c.revoked_at && <button className="btn-ghost px-2.5 py-1.5 text-xs text-rose-300" onClick={() => onOpen(c, 'revoke')}><ShieldX size={13} /> Revoke</button>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
