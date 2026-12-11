import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Copy, KeyRound, Shuffle } from 'lucide-react'
import { useAdminAction } from '../../../lib/queries'
import { errorMessage } from '../../../lib/supabase'
import type { Profile } from '../../../lib/types'
import { Modal } from '../../../components/ui'
import { Err, Form, FormError } from '../../../components/Form'
import { genPassword } from './password'
import { Busy } from '../../../components/Busy'

export function ResetPasswordModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const act = useAdminAction()
  const [pw, setPw] = useState(genPassword)
  const [done, setDone] = useState(false)
  useEffect(() => { if (user) { setPw(genPassword()); setDone(false); act.reset() } }, [user])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    act.mutate({ fn: 'admin_set_password', args: { p_user_id: user.id, p_password: pw } }, {
      onSuccess: () => { setDone(true); toast.success('Password reset') },
    })
  }

  return (
    <Modal open={!!user} onClose={onClose} title="Reset password">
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
        <Form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-sm text-ink-300">Set a new password for <b className="text-ink-100">{user?.full_name}</b> ({[user?.username, user?.email].filter(Boolean).join(' · ')}).</p>
          <div className="flex gap-2">
            <input id="rp-pw" className="input font-mono" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} aria-label="New password" />
            <button type="button" className="btn-ghost" onClick={() => setPw(genPassword())} title="Generate"><Shuffle size={16} /></button>
          </div>
          <Err for="rp-pw" />
          <FormError text={act.error ? errorMessage(act.error) : ''} />
          <button className="btn-primary" disabled={act.isPending}><Busy busy={act.isPending} text="Resetting…" icon={<KeyRound size={16} />}>Reset password</Busy></button>
        </Form>
      )}
    </Modal>
  )
}
