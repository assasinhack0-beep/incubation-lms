import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Pencil } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../../auth/AuthProvider'
import { qk, useAdminAction } from '../../../lib/queries'
import { errorMessage } from '../../../lib/supabase'
import { useCan, type Perm } from '../../../lib/perms'
import type { TrackId } from '../../../content'
import type { Batch, Profile, Role } from '../../../lib/types'
import { Modal, Spinner } from '../../../components/ui'
import { Err, Form, FormError } from '../../../components/Form'
import { RoleFields } from './RoleFields'
import { PermissionPicker } from './PermissionPicker'

export function EditUserModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const act = useAdminAction()
  const qc = useQueryClient()
  const { profile: me } = useAuth()
  const { isSuper, batches: myBatches } = useCan()
  const [name, setName] = useState('')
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
    setName(user.full_name); setRole(user.role); setTrack(user.track_id ?? ''); setBatch(user.batch ?? ''); setActive(user.is_active)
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
        <div><label className="label" htmlFor="en">Full name</label><input id="en" className="input" required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /><Err for="en" /></div>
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
        <button className="btn-primary" disabled={act.isPending}>{act.isPending ? <Spinner /> : <Pencil size={16} />} Save changes</button>
      </Form>
    </Modal>
  )
}
