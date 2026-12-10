import { ScrollText } from 'lucide-react'
import { useAuditLog } from '../../lib/queries'
import type { AuditRow } from '../../lib/types'
import { PageHeader } from '../../components/Layout'
import { Empty, PageLoader, Spinner } from '../../components/ui'
import { useTitle } from '../../lib/useTitle'

const ACTION: Record<string, string> = {
  'user.create': 'added', 'user.update': 'edited', 'user.permissions': 'changed permissions of',
  'user.password_reset': 'reset the password of', 'user.delete': 'deleted',
  'attendance.set': 'set attendance for', 'announcement.send': 'sent an announcement',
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
  const q = useAuditLog()
  if (q.isLoading) return <PageLoader />
  const rows = q.data ?? []
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Who changed what. Kept for a year; only the super admin can see it." />
      {rows.length === 0 ? <Empty icon="📜" title="Nothing logged yet" text="Changes to people, permissions, attendance, announcements and settings show up here." /> : (
        <div className="card divide-y divide-white/[0.05]">
          {rows.map((r) => (
            <div key={r.id} className="flex gap-3 p-3 sm:p-4">
              <ScrollText size={16} className="mt-0.5 shrink-0 text-ink-400" />
              <div className="min-w-0 flex-1 text-sm">
                <div><b>{r.actor_name ?? 'System'}</b> {ACTION[r.action] ?? r.action} {r.target_name && <b>{r.target_name}</b>}</div>
                {detailText(r) && <div className="mt-0.5 truncate text-xs text-ink-400" title={detailText(r)}>{detailText(r)}</div>}
              </div>
              <time className="shrink-0 text-xs text-ink-400" dateTime={r.at}>{new Date(r.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time>
            </div>
          ))}
        </div>
      )}
      {q.hasNextPage && (
        <button className="btn-ghost mx-auto mt-4 flex" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage && <Spinner />} Load more
        </button>
      )}
    </div>
  )
}
