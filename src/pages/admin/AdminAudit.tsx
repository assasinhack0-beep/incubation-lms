import { useState } from 'react'
import { ScrollText } from 'lucide-react'
import { Segment } from '../../components/Segment'
import { ClientErrors } from '../../components/ClientErrors'
import { useAuditLog } from '../../lib/queries'
import type { AuditRow } from '../../lib/types'
import { PageHeader } from '../../components/Layout'
import { Empty, PageLoader } from '../../components/ui'
import { useTitle } from '../../lib/useTitle'
import { throwIfFailed } from '../../lib/errors'
import { plain } from '../../lib/plain'
import { Busy } from '../../components/Busy'

const ACTION: Record<string, string> = {
  'user.create': 'added', 'user.update': 'edited', 'user.permissions': 'changed permissions of',
  'user.password_reset': 'reset the password of', 'user.login': 'changed the sign-in details of', 'user.delete': 'deleted',
  'attendance.set': 'set attendance for', 'attendance.timing': 'set a custom class timing for', 'attendance.timing_removed': 'removed the custom class timing of', 'announcement.send': 'sent an announcement',
  'certificate.issue': 'issued a certificate to', 'certificate.reissue': 're-issued the certificate of', 'certificate.revoke': 'revoked the certificate of', 'certificate.settings': 'changed certificate settings',
  'signup.create': 'signed up', 'signup.approve': 'approved the sign-up of', 'signup.reject': 'rejected the sign-up of', 'signup.settings': 'changed student sign-up',
  'announcement.delete': 'deleted an announcement', 'settings.update': 'changed app settings', 'settings.schedule': 'changed class times', 'settings.project_url': 'connected server jobs to this project',
}

function detailText(r: AuditRow) {
  const d = r.details ?? {}
  return Object.entries(d)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') || 'none' : typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ')
}

export default function AdminAudit() {
  useTitle('Audit log')
  const [tab, setTab] = useState<'changes' | 'errors'>('changes')
  const q = useAuditLog(tab === 'changes')
  throwIfFailed(q.error, !!q.data)
  const rows = q.data ?? []
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Who changed what (kept a year), and errors people ran into (kept 30 days). Only the super admin can see this.">
        <Segment value={tab} onChange={setTab} options={[['changes', 'Changes'], ['errors', 'App errors']]} />
      </PageHeader>
      {tab === 'errors' ? <ClientErrors /> : q.isLoading ? <PageLoader /> : rows.length === 0 ? <Empty icon={<ScrollText size={24} />} title="Nothing logged yet" text="Changes to people, permissions, attendance, announcements and settings show up here." /> : (
        <div className="card divide-y divide-white/[0.05]">
          {rows.map((r) => (
            <div key={r.id} className="flex gap-3 p-3 sm:p-4">
              <ScrollText size={16} className="mt-0.5 shrink-0 text-ink-400" />
              <div className="min-w-0 flex-1 text-sm">
                <div><b>{plain(r.actor_name) || 'System'}</b> {ACTION[r.action] ?? r.action} {r.target_name && <b>{r.target_name}</b>}</div>
                {detailText(r) && <div className="mt-0.5 text-xs break-words text-ink-400 sm:truncate" title={detailText(r)}>{detailText(r)}</div>}
              </div>
              <time className="shrink-0 text-xs text-ink-400" dateTime={r.at}>{new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time>
            </div>
          ))}
        </div>
      )}
      {tab === 'changes' && q.hasNextPage && (
        <button className="btn-ghost mx-auto mt-4 flex" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          <Busy busy={q.isFetchingNextPage} text="Loading…">Load more</Busy>
        </button>
      )}
    </div>
  )
}
