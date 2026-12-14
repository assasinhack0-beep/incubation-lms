import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Bot, RefreshCw, Save } from 'lucide-react'
import { useAdminSettings, useSaveSettings } from '../../../lib/queries'
import { syncCatalog } from '../../../lib/aiCatalog'
import { errorMessage } from '../../../lib/supabase'

import { Busy } from '../../../components/Busy'
import { Switch } from '../../../components/ui'

/** AI review (Groq): on/off, model, confidence needed for automatic decisions, task-text sync. */
export function AiSetup({ isSuper = false }: { isSuper?: boolean }) {
  const q = useAdminSettings()
  const save = useSaveSettings()
  const [model, setModel] = useState('')
  const [threshold, setThreshold] = useState(0.8)
  const [syncing, setSyncing] = useState(false)
  const s = q.data
  useEffect(() => { if (s?.ai_model) setModel(s.ai_model); if (s?.ai_threshold) setThreshold(s.ai_threshold) }, [s?.ai_model, s?.ai_threshold])
  if (!s || s.ai_enabled === undefined) return null // AI migration not run yet

  const toggle = async () => {
    try {
      if (!s.ai_enabled) await syncCatalog(s.catalog_hash, true)
      await save.mutateAsync({ ai_enabled: !s.ai_enabled })
      toast.success(s.ai_enabled ? 'AI review is off' : 'AI review is on')
    } catch (e) { toast.error(errorMessage(e)) }
  }
  const flipFull = () => save.mutate({ ai_full_auto: !s.ai_full_auto }, {
    onSuccess: () => toast.success(s.ai_full_auto ? 'Fully automatic is off' : 'Fully automatic is on: the AI decides every link and written task'),
    onError: (e) => toast.error(errorMessage(e)),
  })
  const saveOpts = () => save.mutate({ ai_model: model.trim(), ai_threshold: threshold }, { onSuccess: () => toast.success('Saved'), onError: (e) => toast.error(errorMessage(e)) })
  const resync = async () => {
    setSyncing(true)
    try { const n = await syncCatalog(s.catalog_hash, true); toast.success(`Task texts synced (${n})`); q.refetch() } catch (e) { toast.error(errorMessage(e)) }
    setSyncing(false)
  }

  return (
    <div className="card mt-5 p-5">
      <div className="mb-2 flex items-center gap-2 font-bold"><Bot size={18} /> AI review (Groq)</div>
      <p className="text-sm text-ink-300">
        Written answers are decided automatically when the AI is confident; links get a suggestion you confirm in one click.
        Change this per task in <Link to="/admin/roadmaps" className="text-cyan-300 hover:underline">Roadmaps</Link>. You can always override.
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-ink-400">
        <li>Supabase → Edge Functions → deploy <code className="rounded bg-white/10 px-1">ai-review</code> (from the repo, “Verify JWT” off). Redeploy it after updates.</li>
        <li>Edge Functions → Secrets: add <code className="rounded bg-white/10 px-1">GROQ_API_KEY</code> (from console.groq.com → API Keys).</li>
        <li>Turn it on here.</li>
      </ol>
      <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={!!s.ai_enabled} onChange={toggle} disabled={save.isPending} />
        AI review is {s.ai_enabled ? 'on' : 'off'}
      </label>
      {s.ai_full_auto !== undefined && (
        <div className="mt-4 flex items-start justify-between gap-4 rounded-xl border border-white/[0.06] p-3" data-testid="ai-full-auto">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Fully automatic</p>
            <p className="text-xs text-ink-400">
              {s.ai_full_auto
                ? 'On: the AI decides every link and written task (except tasks set to "manual"), opens public pages, and sends back private links and suspicious answers. Spot-check in Review → Check AI decisions.'
                : 'Off: the per-task settings decide. Only the super admin can change this.'}
            </p>
          </div>
          {isSuper ? <Switch on={!!s.ai_full_auto} label="Fully automatic" onChange={flipFull} /> : <span className="chip shrink-0">{s.ai_full_auto ? 'On' : 'Off'}</span>}
        </div>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="ai-model">Groq model</label>
          <input id="ai-model" className="input font-mono text-sm" value={model} onChange={(e) => setModel(e.target.value)} maxLength={80} />
        </div>
        <div>
          <label className="label" htmlFor="ai-th">Auto-decide when at least {Math.round(threshold * 100)}% sure</label>
          <input id="ai-th" type="range" min={0.5} max={0.99} step={0.01} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="mt-3 w-full accent-violet-500" />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-primary" onClick={saveOpts} disabled={save.isPending}><Busy busy={save.isPending} text="Saving…" icon={<Save size={16} />}>Save</Busy></button>
        <button className="btn-ghost" onClick={resync} disabled={syncing}><Busy busy={syncing} text="Syncing…" icon={<RefreshCw size={16} />}>Sync task texts</Busy></button>
      </div>
    </div>
  )
}
