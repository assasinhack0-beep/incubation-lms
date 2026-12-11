import { lazy, Suspense, useState } from 'react'
import { toast } from 'sonner'
import { KeyRound, Save, UserRound } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useMe } from '../../auth/AuthProvider'
import { supabase, errorMessage } from '../../lib/supabase'
import { qk } from '../../lib/queries'
import { can, isStaff } from '../../lib/perms'
import { PageHeader } from '../../components/Layout'
import { Avatar, TrackBadge } from '../../components/ui'
import { AvatarEditor } from '../../components/AvatarEditor'
import { TwoStepCard } from '../../components/TwoStepCard'
import { InstallCard, NotificationSettings } from '../../components/prompts'
import { AppearanceCard } from '../../components/ThemeControls'
import { useTitle } from '../../lib/useTitle'
import { Busy } from '../../components/Busy'

const AdminSetup = lazy(() => import('../admin/setup/AdminSetup'))

export default function SettingsPage() {
  useTitle('Settings')
  const me = useMe()
  const qc = useQueryClient()
  const [name, setName] = useState(me.full_name)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState<'name' | 'pw' | null>(null)
  const [photo, setPhoto] = useState(false)

  const saveName = async () => {
    if (!name.trim()) return toast.error('Name cannot be empty.')
    setBusy('name')
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', me.id)
    setBusy(null)
    if (error) return toast.error(errorMessage(error))
    qc.setQueryData(qk.profile(me.id), { ...me, full_name: name.trim() })
    toast.success('Name updated')
  }

  const savePw = async () => {
    if (pw.length < 8) return toast.error('Password must be at least 8 characters.')
    if (pw !== pw2) return toast.error('Passwords do not match.')
    setBusy('pw')
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(null)
    if (error) return toast.error(errorMessage(error))
    setPw(''); setPw2('')
    toast.success('Password changed')
  }

  return (
    <div className="max-w-xl">
      <PageHeader title="Settings" subtitle={[me.username && `Username: ${me.username}`, me.email].filter(Boolean).join(' · ')} />
      <div className="card p-5">
        <div className="mb-4 flex items-center gap-2 font-bold"><UserRound size={18} /> Profile</div>
        <button type="button" className="mb-4 flex items-center gap-3 rounded-xl text-left text-sm text-ink-300 hover:text-white" onClick={() => setPhoto(true)}>
          <Avatar name={me.full_name} id={me.id} v={me.avatar_version} size={56} />
          <span><span className="font-semibold text-ink-100">{me.avatar_version ? 'Change photo' : 'Add a photo'}</span><br />Everyone in the app can see it.</span>
        </button>
        <AvatarEditor userId={me.id} name={me.full_name} version={me.avatar_version} open={photo} onClose={() => setPhoto(false)} />
        <label className="label" htmlFor="name">Full name</label>
        <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        {me.role === 'student' && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-300">
            Field: <TrackBadge id={me.track_id} /> {me.batch && <span className="chip bg-white/5 capitalize">{me.batch} batch</span>}
          </div>
        )}
        <button className="btn-primary mt-4" onClick={saveName} disabled={busy !== null}><Busy busy={busy === 'name'} text="Saving…" icon={<Save size={16} />}>Save</Busy></button>
      </div>
      <div className="card mt-5 p-5">
        <div className="mb-4 flex items-center gap-2 font-bold"><KeyRound size={18} /> Change password</div>
        <label className="label" htmlFor="pw">New password</label>
        <input id="pw" type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        <label className="label mt-3" htmlFor="pw2">Repeat new password</label>
        <input id="pw2" type="password" className="input" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
        <button className="btn-primary mt-4" onClick={savePw} disabled={busy !== null}><Busy busy={busy === 'pw'} text="Updating…" icon={<KeyRound size={16} />}>Update password</Busy></button>
      </div>
      {isStaff(me) && <TwoStepCard />}
      <AppearanceCard />
      <NotificationSettings />
      <InstallCard />
      {can(me, 'settings') && (
        <Suspense fallback={<div className="card mt-5 h-40 skeleton" />}>
          <AdminSetup />
        </Suspense>
      )}
    </div>
  )
}
