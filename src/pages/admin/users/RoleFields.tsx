import { TRACKS, type TrackId } from '../../../content'
import type { Batch, Role } from '../../../lib/types'
import { cx } from '../../../components/ui'

const ROLE_LABEL: Record<Role, string> = { student: '🎓 Student', admin: '🧑‍🏫 Trainer (admin)', super_admin: '👑 Super admin' }

const pill = (on: boolean) =>
  cx('rounded-xl border px-3 py-2.5 text-sm font-semibold transition', on ? 'border-violet-400/60 bg-violet-500/15 text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')

/** Role picker (only shown to the super admin) + field and batch for students. */
export function RoleFields({ role, setRole, roles, track, setTrack, batch, setBatch }: {
  role: Role; setRole: (r: Role) => void; roles: Role[]
  track: TrackId | ''; setTrack: (t: TrackId | '') => void
  batch: Batch | ''; setBatch: (b: Batch | '') => void
}) {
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
                  style={track === t.id ? { background: `linear-gradient(135deg, ${t.from}66, ${t.to}44)` } : undefined}
                >
                  <span>{t.emoji}</span><span className="truncate">{t.title}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">Batch</label>
            <div className="grid grid-cols-2 gap-2">
              {(['boys', 'girls'] as Batch[]).map((b) => (
                <button key={b} type="button" onClick={() => setBatch(b)} className={cx(pill(batch === b), 'capitalize')}>{b}</button>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  )
}
