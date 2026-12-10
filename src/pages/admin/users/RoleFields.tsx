import { TRACKS, type TrackId } from '../../../content'
import type { Batch, Role } from '../../../lib/types'
import { cx } from '../../../components/ui'
import { BATCHES, batchLabel } from '../../../lib/perms'
import { Check } from 'lucide-react'

const ROLE_LABEL: Record<Role, string> = { student: 'Student', admin: 'Trainer (admin)', super_admin: 'Super admin' }

const pill = (on: boolean) =>
  cx('rounded-xl border px-3 py-2.5 text-sm font-semibold transition', on ? 'border-violet-400/60 bg-violet-500/15 text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')

/**
 * Role picker (only shown to the super admin), field and batch for students (limited to the batches
 * I look after), and for trainers the batches they look after (super admin only).
 */
export function RoleFields({ role, setRole, roles, track, setTrack, batch, setBatch, batchOptions = BATCHES, batches, setBatches }: {
  role: Role; setRole: (r: Role) => void; roles: Role[]
  track: TrackId | ''; setTrack: (t: TrackId | '') => void
  batch: Batch | ''; setBatch: (b: Batch | '') => void
  batchOptions?: Batch[]
  batches?: Batch[]; setBatches?: (b: Batch[]) => void
}) {
  const toggle = (b: Batch) => setBatches?.(batches?.includes(b) ? batches.filter((x) => x !== b) : [...(batches ?? []), b])
  return (
    <>
      {roles.length > 1 && (
        <div>
          <label className="label">Role</label>
          <div className="grid gap-2 sm:grid-cols-3">
            {roles.map((r) => <button key={r} type="button" onClick={() => setRole(r)} className={pill(role === r)}>{ROLE_LABEL[r]}</button>)}
          </div>
        </div>
      )}
      {role === 'student' && (
        <>
          <div>
            <label className="label">Field</label>
            <div className="grid grid-cols-2 gap-2">
              {TRACKS.map((t) => (
                <button
                  key={t.id} type="button" onClick={() => setTrack(t.id)}
                  className={cx('flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition', track === t.id ? 'border-transparent text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')}
                  style={track === t.id ? { background: `${t.from}33`, borderColor: t.from } : undefined}
                >
                  <span className="truncate">{t.title}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">Batch</label>
            <div className="grid grid-cols-2 gap-2">
              {batchOptions.map((b) => (
                <button key={b} type="button" onClick={() => setBatch(b)} className={pill(batch === b)}>{batchLabel(b)}</button>
              ))}
            </div>
          </div>
        </>
      )}
      {role === 'admin' && batches && setBatches && (
        <div>
          <label className="label">Looks after</label>
          <div className="grid grid-cols-2 gap-2">
            {BATCHES.map((b) => (
              <button key={b} type="button" role="checkbox" aria-checked={batches.includes(b)} onClick={() => toggle(b)} className={pill(batches.includes(b))}>
                {batches.includes(b) && <Check size={13} className="-ml-0.5 inline" />} {batchLabel(b)} batch
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-ink-400">The trainer sees and manages only these students: reviews, attendance, leave, reports, announcements.</p>
        </div>
      )}
    </>
  )
}
