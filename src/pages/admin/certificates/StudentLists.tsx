import { Link } from 'react-router-dom'
import { Award } from 'lucide-react'
import { Avatar, ProgressBar, TrackBadge } from '../../../components/ui'
import { TRACK_BY_ID, type TrackId } from '../../../content'
import { batchLabel } from '../../../lib/perms'
import type { CertListRow } from '../../../lib/types'

function Who({ r }: { r: CertListRow }) {
  return (
    <Link to={`/admin/students/${r.id}`} className="flex min-w-0 items-center gap-3 hover:underline">
      <Avatar name={r.full_name} id={r.id} v={r.avatar_version} />
      <div className="min-w-0">
        <p className="truncate font-semibold">{r.full_name}</p>
        <p className="text-xs text-ink-400">{r.batch ? batchLabel(r.batch) : 'No batch'}{!r.is_active && ' · paused'}</p>
      </div>
    </Link>
  )
}

export function ReadyList({ rows, onIssue }: { rows: CertListRow[]; onIssue: (r: CertListRow) => void }) {
  return (
    <ul className="card divide-y divide-white/[0.06]" data-testid="cert-ready">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
          <div className="flex-1"><Who r={r} /></div>
          <TrackBadge id={r.track_id as TrackId} />
          <span className="text-xs text-ink-400 tabular-nums">{r.levels} of {r.levels} levels</span>
          <button className="btn-primary py-1.5" onClick={() => onIssue(r)}><Award size={15} /> Issue</button>
        </li>
      ))}
    </ul>
  )
}

export function ProgressList({ rows }: { rows: CertListRow[] }) {
  const sorted = [...rows].sort((a, b) => b.done / (b.total || 1) - a.done / (a.total || 1))
  return (
    <ul className="card divide-y divide-white/[0.06]">
      {sorted.map((r) => {
        const meta = TRACK_BY_ID[r.track_id as TrackId]
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="flex-1"><Who r={r} /></div>
            <div className="w-full sm:w-64">
              <div className="mb-1 flex justify-between text-xs text-ink-400"><span>{r.levels_done} of {r.levels} levels</span><span className="tabular-nums">{r.done}/{r.total} tasks</span></div>
              <ProgressBar pct={r.total ? r.done / r.total : 0} from={meta?.from} to={meta?.to} height={6} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
