import { useState } from 'react'
import { toast } from 'sonner'
import { Link2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAdminSettings, qk } from '../../../lib/queries'
import { errorMessage, supabase } from '../../../lib/supabase'

import { Busy } from '../../../components/Busy'

const base = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')

/**
 * Pushes, reminders and AI call this project's Edge Functions; their address is stored in the database, not in
 * the code. Shown when it is missing or points to another project (e.g. right after moving region).
 */
export function ProjectUrlSetup() {
  const s = useAdminSettings().data
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  if (!s || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base)) return null // local development uses an internal address
  const want = `${base}/functions/v1/push`
  if (s.push_url === want) return null

  const fix = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('set_project_url', { p_url: base })
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    toast.success('Notifications, reminders and AI now use this project')
    qc.invalidateQueries({ queryKey: qk.settings })
  }

  return (
    <div className="card mb-5 border-amber-400/40 bg-amber-400/[0.07] p-5" data-testid="project-url">
      <div className="flex items-center gap-2 font-bold text-amber-200"><Link2 size={18} /> Connect the server jobs to this project</div>
      <p className="mt-1 text-sm text-ink-200">
        {s.push_url
          ? <>Notifications, reminders and AI review still call <code className="rounded bg-white/10 px-1 text-xs">{new URL(s.push_url).host}</code>, not this project.</>
          : <>Notifications, reminders and AI review are waiting for this project's address.</>}
      </p>
      <button className="btn-primary mt-3" onClick={fix} disabled={busy}><Busy busy={busy} text="Saving…" icon={<Link2 size={16} />}>Use this project</Busy></button>
    </div>
  )
}
