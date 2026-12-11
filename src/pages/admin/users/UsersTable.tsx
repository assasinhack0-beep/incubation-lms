import { Link } from 'react-router-dom'
import { m } from 'motion/react'
import { KeyRound, Pencil, Trash2 } from 'lucide-react'
import { useAuth } from '../../../auth/AuthProvider'
import { timeAgo } from '../../../lib/progress'
import { PERMISSIONS, roleLabel } from '../../../lib/perms'
import type { Profile } from '../../../lib/types'
import { Avatar, TrackBadge, cx } from '../../../components/ui'
import { useUserPolicy } from './policy'
import { LateBadge } from '../../../components/LateBadge'
import { useIsLateComer } from '../../../lib/queries'

type Act = (u: Profile) => void

export function UsersTable({ users, onEdit, onReset, onDelete }: { users: Profile[]; onEdit: Act; onReset: Act; onDelete: Act }) {
  const { profile: me } = useAuth()
  const policy = useUserPolicy()
  const isLate = useIsLateComer()
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead className="text-left text-xs text-ink-400 uppercase">
          <tr className="border-b border-white/[0.06]">
            <th className="p-3 pl-4">Name</th><th className="p-3">Role</th><th className="p-3">Field / access</th><th className="p-3">Batch</th><th className="p-3">Last seen</th><th className="p-3 pr-4 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u, i) => {
            const may = policy(u, me?.id)
            return (
              <m.tr key={u.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i * 0.02, 0.3) }} className={cx('border-b border-white/[0.04] last:border-0', !u.is_active && 'text-ink-400')}>
                <td className="p-3 pl-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={u.full_name} size={34} id={u.id} v={u.avatar_version} />
                    <div className="min-w-0">
                      {u.role === 'student' ? <Link to={`/admin/students/${u.id}`} className="font-semibold hover:underline">{u.full_name}</Link> : <span className="font-semibold">{u.full_name}</span>}
                      <div className="truncate text-xs text-ink-400"><span className="font-mono" data-testid="username">{u.username}</span>{u.email && ` · ${u.email}`}</div>
                    </div>
                  </div>
                </td>
                <td className="p-3">
                  <span className={cx('chip', u.role === 'super_admin' ? 'bg-amber-400/15 text-amber-200' : u.role === 'admin' ? 'bg-violet-500/15 text-violet-200' : 'bg-white/5 text-ink-300')}>{roleLabel(u.role)}</span>
                  {!u.is_active && <span className="chip ml-1 bg-white/5 text-ink-400">Inactive</span>}
                  {isLate(u.id) && <LateBadge className="ml-1" />}
                </td>
                <td className="p-3">{u.role === 'student' ? <TrackBadge id={u.track_id} /> : <Access u={u} />}</td>
                <td className="p-3 text-ink-300 capitalize">{u.role === 'admin' ? (u.batches?.length === 1 ? u.batches[0] : 'Both') : u.role === 'super_admin' ? 'All' : u.batch ?? '—'}</td>
                <td className="p-3 text-ink-300">{timeAgo(u.last_seen_at)}</td>
                <td className="p-3 pr-4">
                  <div className="flex justify-end gap-1">
                    {may.edit && <IconBtn label="Edit" onClick={() => onEdit(u)}><Pencil size={15} /></IconBtn>}
                    {may.reset && <IconBtn label="Reset password" onClick={() => onReset(u)}><KeyRound size={15} /></IconBtn>}
                    {may.remove && <IconBtn label="Delete" danger onClick={() => onDelete(u)}><Trash2 size={15} /></IconBtn>}
                  </div>
                </td>
              </m.tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Access({ u }: { u: Profile }) {
  if (u.role === 'super_admin') return <span className="text-xs text-ink-300">Everything</span>
  const n = u.permissions?.length ?? 0
  const names = PERMISSIONS.filter(([p]) => u.permissions?.includes(p)).map(([, l]) => l.split(' (')[0]).join(', ')
  return <span className="text-xs text-ink-300" title={names}>{n === 0 ? 'View only' : n === PERMISSIONS.length ? 'All permissions' : `${n} of ${PERMISSIONS.length} permissions`}</span>
}

function IconBtn({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className={cx('rounded-lg p-2 transition', danger ? 'text-rose-300 hover:bg-rose-500/15' : 'text-ink-300 hover:bg-white/10 hover:text-white')}>
      {children}
    </button>
  )
}
