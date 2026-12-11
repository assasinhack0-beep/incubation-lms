import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Trash2 } from 'lucide-react'
import { useAdminAction } from '../../../lib/queries'
import { removeAvatar } from '../../../lib/avatar'
import { errorMessage } from '../../../lib/supabase'
import type { Profile } from '../../../lib/types'
import { Modal } from '../../../components/ui'
import { Busy } from '../../../components/Busy'

export function DeleteUserModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const act = useAdminAction()
  const [confirm, setConfirm] = useState('')
  useEffect(() => setConfirm(''), [user])
  const go = async () => {
    if (!user) return
    // Delete the photo file through the Storage API first (after the account is gone, nobody may touch it).
    if (user.avatar_version) await removeAvatar(user.id, false).catch(() => undefined)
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
      <button className="btn-danger mt-4 w-full" disabled={confirm !== 'DELETE' || act.isPending} onClick={go}><Busy busy={act.isPending} text="Deleting…" icon={<Trash2 size={16} />}>Delete forever</Busy></button>
    </Modal>
  )
}
