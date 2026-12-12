import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { KeyRound, Pencil } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../auth/AuthProvider'
import { qk, useAdminAction } from '../../../lib/queries'
import { errorMessage } from '../../../lib/supabase'
import { useCan, type Perm } from '../../../lib/perms'
import type { TrackId } from '../../../content'
import type { Batch, Profile, Role } from '../../../lib/types'
import { Modal } from '../../../components/ui'
import { Err, Form, FormError } from '../../../components/Form'
import { RoleFields } from './RoleFields'
import { PermissionPicker } from './PermissionPicker'
import { UsernameField } from './UsernameField'
import { Busy } from '../../../components/Busy'

export function EditUserModal({ user, onClose, onResetPassword }: { user: Profile | null; onClose: () => void; onResetPassword?: () => void }) {
  const act = useAdminAction()
  const qc = useQueryClient()
  const { profile: me } = useAuth()
  const { isSuper, can, batches: myBatches } = useCan()
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('student')
  const [track, setTrack] = useState<TrackId | ''>('')
  const [batch, setBatch] = useState<Batch | ''>('')
  const [active, setActive] = useState(true)
  const [perms, setPerms] = useState<Perm[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [failed, setFailed] = useState('')

  useEffect(() => {
    if (!user) return
    setFailed('')
    setName(user.full_name); setUsername(user.username ?? ''); setEmail(user.email ?? ''); setRole(user.role); setTrack(user.track_id ?? ''); setBatch(user.batch ?? ''); setActive(user.is_active)
    setPerms((user.permissions ?? []) as Perm[]); setBatches(user.batches ?? ['boys', 'girls'])
  }, [user])

  const self = user?.id === me?.id
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    if (role === 'student' && !track) return toast.error('Pick a field for the student.')
    if (isSuper && role === 'admin' && !batches.length) return toast.error('Pick at least one batch for the trainer.')
    setFailed('')
    try {
      // Sign-in details first: a taken username stops the save before anything else changes.
      if (username !== (user.username ?? '') || email.trim().toLowerCase() !== (user.email ?? '')) {
        await act.mutateAsync({ fn: 'admin_set_login', args: { p_user_id: user.id, p_username: username, p_email: email.trim() || null } })
      }
      await act.mutateAsync({ fn: 'admin_update_user', args: { p_user_id: user.id, p_full_name: name, p_role: role, p_track: role === 'student' ? track : null, p_batch: role === 'student' && batch ? batch : null, p_is_active: active } })
      const old = [...(user.permissions ?? [])].sort().join()
      if (isSuper && role === 'admin' && (user.role !== 'admin' || old !== [...perms].sort().join())) {
        await act.mutateAsync({ fn: 'super_set_permissions', args: { p_user_id: user.id, p_permissions: perms } })
      }
      if (isSuper && role === 'admin' && [...(user.batches ?? ['boys', 'girls'])].sort().join() !== [...batches].sort().join()) {
        await act.mutateAsync({ fn: 'super_set_batches', args: { p_user_id: user.id, p_batches: batches } })
      }
      qc.invalidateQueries({ queryKey: qk.profile(user.id) })
      toast.success('Saved')
      onClose()
    } catch (err) {
      setFailed(errorMessage(err)) // what was typed stays in the form
    }
  }

  return (
    <Modal open={!!user} onClose={onClose} title={`Edit ${user?.full_name ?? ''}`} wide>
      <Form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="en">Full name</label><input id="en" className="input" required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /><Err for="en" /></div>
          {user && <UsernameField key={user.id} id="eu" value={username} onChange={setUsername} name={name} userId={user.id} />}
        </div>
        <div>
          <label className="label" htmlFor="ee">Email <span className="font-normal text-ink-400">(optional)</span></label>
          <input id="ee" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          <Err for="ee" />
          <p className="mt-1 text-xs text-ink-400">{email.trim() ? 'They can sign in with the username or this email.' : 'Without an email they sign in with the username only.'}</p>
        </div>
        {onResetPassword && !self && (user?.role === 'student' ? can('passwords.reset') : isSuper) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] px-3 py-2 text-sm">
            <span className="text-ink-300">Passwords are never shown. You can set a new one.</span>
            <button type="button" className="btn-ghost py-1.5" onClick={onResetPassword}><KeyRound size={15} /> Set new password</button>
          </div>
        )}
        <RoleFields role={role} setRole={setRole} roles={isSuper && !self ? ['student', 'admin', 'super_admin'] : [role]} track={track} setTrack={setTrack} batch={batch} setBatch={setBatch} batchOptions={myBatches}
          {...(isSuper ? { batches, setBatches } : {})} />
        {isSuper && role === 'admin' && <PermissionPicker value={perms} onChange={setPerms} />}
        {user && user.track_id && track && track !== user.track_id && (
          <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">Changing the field starts the student on a new roadmap. Their old progress is kept and comes back if you switch back.</p>
        )}
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={active} onChange={(e) => setActive(e.target.checked)} disabled={self} />
          Active (inactive accounts cannot use the app)
        </label>
        <FormError text={failed} />
        <button className="btn-primary" disabled={act.isPending}><Busy busy={act.isPending} text="Saving…" icon={<Pencil size={16} />}>Save changes</Busy></button>
      </Form>
    </Modal>
  )
}
