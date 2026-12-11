import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, Shuffle, UserPlus } from 'lucide-react'
import { useAdminAction } from '../../../lib/queries'
import { errorMessage } from '../../../lib/supabase'
import { useCan, type Perm } from '../../../lib/perms'
import type { TrackId } from '../../../content'
import type { Batch, Role } from '../../../lib/types'
import { Modal, Spinner } from '../../../components/ui'
import { Err, Form, FormError } from '../../../components/Form'
import { RoleFields } from './RoleFields'
import { PermissionPicker } from './PermissionPicker'
import { genPassword } from './password'
import { publicOrigin } from '../../../lib/publicUrl'

export function AddUserModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const act = useAdminAction()
  const { isSuper, batches: myBatches } = useCan()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState(genPassword)
  const [role, setRole] = useState<Role>('student')
  const [track, setTrack] = useState<TrackId | ''>('')
  const [batch, setBatch] = useState<Batch | ''>(myBatches.length === 1 ? myBatches[0] : '')
  const [batches, setBatches] = useState<Batch[]>(['boys', 'girls'])
  const [perms, setPerms] = useState<Perm[]>(['students.create', 'students.edit', 'passwords.reset', 'review', 'attendance', 'announcements'])
  const [created, setCreated] = useState<{ email: string; pw: string; name: string } | null>(null)

  const reset = () => { setName(''); setEmail(''); setPw(genPassword()); setTrack(''); setCreated(null) }
  const close = () => { reset(); act.reset(); onClose() }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (role === 'student' && !track) return toast.error('Pick a field for the student.')
    if (role === 'admin' && !batches.length) return toast.error('Pick at least one batch for the trainer.')
    const args = {
      p_email: email, p_password: pw, p_full_name: name, p_role: role,
      p_track: role === 'student' ? track : null, p_batch: role === 'student' && batch ? batch : null,
      ...(role === 'admin' ? { p_permissions: perms, p_batches: batches } : {}),
    }
    act.mutate({ fn: 'admin_create_user', args }, {
      onSuccess: () => { setCreated({ email: email.trim().toLowerCase(), pw, name }); toast.success(`${name} added`) },
    })
  }

  const creds = created ? `Incubation LMS login\nLink: ${publicOrigin()}\nEmail: ${created.email}\nPassword: ${created.pw}\n(Please change your password in Settings after first login.)` : ''

  return (
    <Modal open={open} onClose={close} title={created ? 'Account ready' : 'Add a person'} wide>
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
        <Form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="n">Full name</label><input id="n" className="input" required value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /><Err for="n" /></div>
            <div><label className="label" htmlFor="e">Email</label><input id="e" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /><Err for="e" /></div>
          </div>
          <div>
            <label className="label" htmlFor="p">Starting password</label>
            <div className="flex gap-2">
              <input id="p" className="input font-mono" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
              <button type="button" className="btn-ghost" onClick={() => setPw(genPassword())} title="Generate"><Shuffle size={16} /></button>
            </div>
            <Err for="p" />
          </div>
          <RoleFields role={role} setRole={setRole} roles={isSuper ? ['student', 'admin', 'super_admin'] : ['student']} track={track} setTrack={setTrack} batch={batch} setBatch={setBatch} batchOptions={myBatches} batches={batches} setBatches={setBatches} />
          {role === 'admin' && <PermissionPicker value={perms} onChange={setPerms} />}
          <FormError text={act.error ? errorMessage(act.error) : ''} />
          <button className="btn-primary mt-2" disabled={act.isPending}>{act.isPending ? <Spinner /> : <UserPlus size={16} />} Create account</button>
        </Form>
      )}
    </Modal>
  )
}
