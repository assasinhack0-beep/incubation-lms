import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { toast } from 'sonner'
import { Copy, KeyRound, Pencil, Shuffle, Trash2, UserPlus } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../auth/AuthProvider'
import { qk, useAdminAction, useOverview } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import { timeAgo } from '../../lib/progress'
import { TRACKS, type TrackId } from '../../content'
import type { Batch, Profile, Role } from '../../lib/types'
import { PageHeader } from '../../components/Layout'
import { Avatar, Empty, Modal, PageLoader, Spinner, TrackBadge, cx } from '../../components/ui'

function genPassword() {
  const words = ['Swift', 'Brave', 'Bright', 'Clever', 'Rapid', 'Solid', 'Sharp', 'Happy']
  const nouns = ['Falcon', 'Tiger', 'River', 'Rocket', 'Comet', 'Cedar', 'Lion', 'Star']
  const a = crypto.getRandomValues(new Uint32Array(3))
  return `${words[a[0] % words.length]}${nouns[a[1] % nouns.length]}${1000 + (a[2] % 9000)}`
}

export default function AdminUsers() {
  const q = useOverview()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(params.get('new') === '1')
  const [edit, setEdit] = useState<Profile | null>(null)
  const [reset, setReset] = useState<Profile | null>(null)
  const [del, setDel] = useState<Profile | null>(null)

  useEffect(() => {
    if (params.get('new') === '1') { setAdding(true); setParams({}, { replace: true }) }
  }, [params, setParams])

  if (q.isLoading) return <PageLoader />
  const users = q.data ?? []

  return (
    <div>
      <PageHeader title="Students & trainers" subtitle={`${users.filter((u) => u.role === 'student').length} students · ${users.filter((u) => u.role === 'admin').length} trainers`}>
        <button className="btn-primary" onClick={() => setAdding(true)}><UserPlus size={16} /> Add person</button>
      </PageHeader>

      {users.length === 0 ? (
        <Empty icon="👥" title="No users yet" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-ink-400 uppercase">
              <tr className="border-b border-white/[0.06]">
                <th className="p-3 pl-4">Name</th><th className="p-3">Role</th><th className="p-3">Field</th><th className="p-3">Batch</th><th className="p-3">Last seen</th><th className="p-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u, i) => (
                <motion.tr key={u.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i * 0.02, 0.3) }} className={cx('border-b border-white/[0.04] last:border-0', !u.is_active && 'opacity-50')}>
                  <td className="p-3 pl-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={u.full_name} size={34} />
                      <div className="min-w-0">
                        {u.role === 'student' ? (
                          <Link to={`/admin/students/${u.id}`} className="font-semibold hover:underline">{u.full_name}</Link>
                        ) : <span className="font-semibold">{u.full_name}</span>}
                        <div className="truncate text-xs text-ink-400">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3"><span className={cx('chip', u.role === 'admin' ? 'bg-violet-500/15 text-violet-200' : 'bg-white/5 text-ink-300')}>{u.role === 'admin' ? 'Trainer' : 'Student'}</span>{!u.is_active && <span className="chip ml-1 bg-white/5 text-ink-400">Inactive</span>}</td>
                  <td className="p-3">{u.role === 'student' ? <TrackBadge id={u.track_id} /> : <span className="text-ink-500">—</span>}</td>
                  <td className="p-3 capitalize text-ink-300">{u.batch ?? '—'}</td>
                  <td className="p-3 text-ink-300">{timeAgo(u.last_seen_at)}</td>
                  <td className="p-3 pr-4">
                    <div className="flex justify-end gap-1">
                      <IconBtn label="Edit" onClick={() => setEdit(u)}><Pencil size={15} /></IconBtn>
                      <IconBtn label="Reset password" onClick={() => setReset(u)}><KeyRound size={15} /></IconBtn>
                      <IconBtn label="Delete" danger onClick={() => setDel(u)}><Trash2 size={15} /></IconBtn>
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AddUserModal open={adding} onClose={() => setAdding(false)} />
      <EditUserModal user={edit} onClose={() => setEdit(null)} />
      <ResetPasswordModal user={reset} onClose={() => setReset(null)} />
      <DeleteUserModal user={del} onClose={() => setDel(null)} />
    </div>
  )
}

function IconBtn({ label, onClick, children, danger }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} className={cx('rounded-lg p-2 transition', danger ? 'text-rose-300 hover:bg-rose-500/15' : 'text-ink-300 hover:bg-white/10 hover:text-white')}>
      {children}
    </button>
  )
}

function RoleFields({ role, setRole, track, setTrack, batch, setBatch }: { role: Role; setRole: (r: Role) => void; track: TrackId | ''; setTrack: (t: TrackId | '') => void; batch: Batch | ''; setBatch: (b: Batch | '') => void }) {
  return (
    <>
      <div>
        <label className="label">Role</label>
        <div className="grid grid-cols-2 gap-2">
          {(['student', 'admin'] as Role[]).map((r) => (
            <button key={r} type="button" onClick={() => setRole(r)} className={cx('rounded-xl border px-3 py-2.5 text-sm font-semibold transition', role === r ? 'border-violet-400/60 bg-violet-500/15 text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')}>
              {r === 'student' ? '🎓 Student' : '🧑‍🏫 Trainer (admin)'}
            </button>
          ))}
        </div>
      </div>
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
                <button key={b} type="button" onClick={() => setBatch(b)} className={cx('rounded-xl border px-3 py-2.5 text-sm font-semibold capitalize transition', batch === b ? 'border-violet-400/60 bg-violet-500/15 text-white' : 'border-white/10 text-ink-300 hover:bg-white/5')}>
                  {b}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  )
}

function AddUserModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const act = useAdminAction()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState(genPassword)
  const [role, setRole] = useState<Role>('student')
  const [track, setTrack] = useState<TrackId | ''>('')
  const [batch, setBatch] = useState<Batch | ''>('')
  const [created, setCreated] = useState<{ email: string; pw: string; name: string } | null>(null)

  const reset = () => { setName(''); setEmail(''); setPw(genPassword()); setTrack(''); setCreated(null) }
  const close = () => { reset(); onClose() }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (role === 'student' && !track) return toast.error('Pick a field for the student.')
    act.mutate(
      { fn: 'admin_create_user', args: { p_email: email, p_password: pw, p_full_name: name, p_role: role, p_track: role === 'student' ? track : null, p_batch: role === 'student' && batch ? batch : null } },
      {
        onSuccess: () => { setCreated({ email: email.trim().toLowerCase(), pw, name }); toast.success(`${name} added`) },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )
  }

  const creds = created ? `Incubation LMS login\nLink: ${window.location.origin}\nEmail: ${created.email}\nPassword: ${created.pw}\n(Please change your password in Settings after first login.)` : ''

  return (
    <Modal open={open} onClose={close} title={created ? 'Account ready 🎉' : 'Add a person'} wide>
      {created ? (
        <div>
          <p className="text-sm text-ink-300">Share these login details with <b className="text-ink-100">{created.name}</b>. They can change the password in Settings.</p>
          <pre className="mt-4 rounded-xl border border-white/10 bg-ink-900 p-4 text-sm whitespace-pre-wrap">{creds}</pre>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => navigator.clipboard.writeText(creds).then(() => toast.success('Copied'))}><Copy size={16} /> Copy details</button>
            <button className="btn-ghost" onClick={reset}><UserPlus size={16} /> Add another</button>
            <button className="btn-ghost" onClick={close}>Done</button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="n">Full name</label><input id="n" className="input" required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
            <div><label className="label" htmlFor="e">Email</label><input id="e" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          </div>
          <div>
            <label className="label" htmlFor="p">Starting password</label>
            <div className="flex gap-2">
              <input id="p" className="input font-mono" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
              <button type="button" className="btn-ghost" onClick={() => setPw(genPassword())} title="Generate"><Shuffle size={16} /></button>
            </div>
          </div>
          <RoleFields role={role} setRole={setRole} track={track} setTrack={setTrack} batch={batch} setBatch={setBatch} />
          <button className="btn-primary mt-2" disabled={act.isPending}>{act.isPending ? <Spinner /> : <UserPlus size={16} />} Create account</button>
        </form>
      )}
    </Modal>
  )
}

export function EditUserModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const act = useAdminAction()
  const qc = useQueryClient()
  const { profile: me } = useAuth()
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('student')
  const [track, setTrack] = useState<TrackId | ''>('')
  const [batch, setBatch] = useState<Batch | ''>('')
  const [active, setActive] = useState(true)

  useEffect(() => {
    if (!user) return
    setName(user.full_name); setRole(user.role); setTrack(user.track_id ?? ''); setBatch(user.batch ?? ''); setActive(user.is_active)
  }, [user])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    if (role === 'student' && !track) return toast.error('Pick a field for the student.')
    act.mutate(
      { fn: 'admin_update_user', args: { p_user_id: user.id, p_full_name: name, p_role: role, p_track: role === 'student' ? track : null, p_batch: role === 'student' && batch ? batch : null, p_is_active: active } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: qk.profile(user.id) })
          toast.success('Saved')
          onClose()
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )
  }

  return (
    <Modal open={!!user} onClose={onClose} title={`Edit ${user?.full_name ?? ''}`} wide>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div><label className="label" htmlFor="en">Full name</label><input id="en" className="input" required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></div>
        <RoleFields role={role} setRole={setRole} track={track} setTrack={setTrack} batch={batch} setBatch={setBatch} />
        {user && user.track_id && track && track !== user.track_id && (
          <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">Changing the field starts the student on a new roadmap. Their old progress is kept and comes back if you switch back.</p>
        )}
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={active} onChange={(e) => setActive(e.target.checked)} disabled={user?.id === me?.id} />
          Active (inactive accounts cannot use the app)
        </label>
        <button className="btn-primary" disabled={act.isPending}>{act.isPending ? <Spinner /> : <Pencil size={16} />} Save changes</button>
      </form>
    </Modal>
  )
}

export function ResetPasswordModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const act = useAdminAction()
  const [pw, setPw] = useState(genPassword)
  const [done, setDone] = useState(false)
  useEffect(() => { if (user) { setPw(genPassword()); setDone(false) } }, [user])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    act.mutate({ fn: 'admin_set_password', args: { p_user_id: user.id, p_password: pw } }, {
      onSuccess: () => { setDone(true); toast.success('Password reset') },
      onError: (err) => toast.error(errorMessage(err)),
    })
  }

  return (
    <Modal open={!!user} onClose={onClose} title={`Reset password`}>
      {done ? (
        <div>
          <p className="text-sm text-ink-300">New password for <b className="text-ink-100">{user?.full_name}</b>:</p>
          <pre className="mt-3 rounded-xl border border-white/10 bg-ink-900 p-4 font-mono text-lg">{pw}</pre>
          <div className="mt-4 flex gap-2">
            <button className="btn-primary" onClick={() => navigator.clipboard.writeText(pw).then(() => toast.success('Copied'))}><Copy size={16} /> Copy</button>
            <button className="btn-ghost" onClick={onClose}>Done</button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-sm text-ink-300">Set a new password for <b className="text-ink-100">{user?.full_name}</b> ({user?.email}).</p>
          <div className="flex gap-2">
            <input className="input font-mono" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} aria-label="New password" />
            <button type="button" className="btn-ghost" onClick={() => setPw(genPassword())} title="Generate"><Shuffle size={16} /></button>
          </div>
          <button className="btn-primary" disabled={act.isPending}>{act.isPending ? <Spinner /> : <KeyRound size={16} />} Reset password</button>
        </form>
      )}
    </Modal>
  )
}

function DeleteUserModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const act = useAdminAction()
  const [confirm, setConfirm] = useState('')
  useEffect(() => setConfirm(''), [user])
  const go = () => {
    if (!user) return
    act.mutate({ fn: 'admin_delete_user', args: { p_user_id: user.id } }, {
      onSuccess: () => { toast.success(`${user.full_name} deleted`); onClose() },
      onError: (err) => toast.error(errorMessage(err)),
    })
  }
  return (
    <Modal open={!!user} onClose={onClose} title="Delete account">
      <p className="text-sm text-ink-300">This permanently deletes <b className="text-ink-100">{user?.full_name}</b> and all their progress and outreach logs. To keep their history, edit them and untick <i>Active</i> instead.</p>
      <label className="label mt-4" htmlFor="dc">Type DELETE to confirm</label>
      <input id="dc" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <button className="btn-danger mt-4 w-full" disabled={confirm !== 'DELETE' || act.isPending} onClick={go}>{act.isPending ? <Spinner /> : <Trash2 size={16} />} Delete forever</button>
    </Modal>
  )
}
