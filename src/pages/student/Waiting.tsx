import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BellRing, Hourglass, LogOut } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { Brand } from '../../components/Layout'
import { ThemeToggle } from '../../components/ThemeControls'
import { Busy } from '../../components/Busy'
import { usePushState } from '../../components/prompts'
import { useAppConfig, qk } from '../../lib/queries'
import { enablePush } from '../../lib/pwa'
import { errorMessage } from '../../lib/supabase'
import { batchLabel } from '../../lib/perms'
import { useTitle } from '../../lib/useTitle'
import { TRACK_BY_ID } from '../../content'

/** Item 22: a self sign-up waiting for approval. The database gives this account nothing but its own profile. */
export function Waiting() {
  useTitle('Waiting for approval')
  const { profile, signOut } = useAuth()
  const qc = useQueryClient()
  const cfg = useAppConfig()
  const [push, refreshPush] = usePushState()
  const [busy, setBusy] = useState(false)
  const id = profile!.id

  // Look again every 15 s and when the app comes back to the front: approval opens the roadmap by itself.
  useEffect(() => {
    const again = () => qc.invalidateQueries({ queryKey: qk.profile(id) })
    const t = setInterval(again, 15_000)
    const vis = () => { if (document.visibilityState === 'visible') again() }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [qc, id])

  const key = cfg.data?.vapid_public_key
  const turnOn = async () => {
    if (!key) return
    setBusy(true)
    try { await enablePush(key); toast.success('We will let you know.'); refreshPush() } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }

  return (
    <div className="relative grid min-h-full place-items-center p-4 sm:p-6">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="card w-full max-w-md p-6 text-center sm:p-8" data-testid="waiting">
        <div className="mb-6 flex justify-center"><Brand /></div>
        <Hourglass size={36} className="mx-auto text-violet-300" aria-hidden />
        <h1 className="mt-4 text-2xl font-semibold">Waiting for your trainer to approve you</h1>
        <p className="mt-2 text-sm text-ink-300">
          Your account is made. Once your trainer approves it, your roadmap opens here by itself. You can close the app and come back later.
        </p>
        <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-xl border border-white/[0.08] bg-ink-800/60 p-4 text-left text-sm">
          <dt className="text-ink-400">Name</dt><dd className="truncate">{profile!.full_name}</dd>
          <dt className="text-ink-400">Username</dt><dd className="truncate font-mono">{profile!.username}</dd>
          {profile!.track_id && <><dt className="text-ink-400">Field</dt><dd>{TRACK_BY_ID[profile!.track_id]?.title}</dd></>}
          {profile!.batch && <><dt className="text-ink-400">Batch</dt><dd>{batchLabel(profile!.batch)}</dd></>}
        </dl>
        <div className="mt-6 flex flex-col gap-2">
          {key && push === 'off' && (
            <button className="btn-primary" onClick={turnOn} disabled={busy}>
              <Busy busy={busy} text="Turning on…" icon={<BellRing size={16} />}>Notify me when I am approved</Busy>
            </button>
          )}
          {push === 'on' && <p className="text-sm text-emerald-300" role="status">You will get a notification when you are approved.</p>}
          <button className="btn-ghost" onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
      </div>
    </div>
  )
}
