import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Copy, RefreshCw, Save, UserPlus } from 'lucide-react'
import { TRACKS, type TrackId } from '../../../content'
import { Switch, cx } from '../../../components/ui'
import { Busy } from '../../../components/Busy'
import { BATCHES, batchLabel } from '../../../lib/perms'
import { errorMessage } from '../../../lib/supabase'
import { useSaveSignupSettings, useSignupSettings, type SignupSettings } from '../../../lib/signup'
import type { Batch } from '../../../lib/types'

const chip = (on: boolean) =>
  cx('rounded-lg border px-3 py-1.5 text-sm font-medium transition', on ? 'border-violet-400/60 bg-violet-500/15 text-ink-100' : 'border-white/10 text-ink-400 hover:bg-white/5')

/** Item 22 (super admin): students make their own accounts while this is on. */
export function SignupSetup() {
  const q = useSignupSettings(true)
  const save = useSaveSignupSettings()
  const s = q.data
  const [code, setCode] = useState('')
  const [tracks, setTracks] = useState<TrackId[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [what, setWhat] = useState('')
  useEffect(() => { if (s) { setCode(s.code); setTracks(s.tracks); setBatches(s.batches) } }, [s])
  if (!s) return null // migration not run yet

  const put = (p: Partial<SignupSettings>, label: string, ok?: string) => {
    setWhat(label)
    save.mutate(p, { onSuccess: () => ok && toast.success(ok), onError: (e) => toast.error(errorMessage(e)) })
  }
  const busy = (label: string) => save.isPending && what === label
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const offerChanged = [...tracks].sort().join() !== [...s.tracks].sort().join() || [...batches].sort().join() !== [...s.batches].sort().join()
  const copy = () => navigator.clipboard?.writeText(s.code).then(() => toast.success('Join code copied'), () => toast.error('Could not copy. Select the code and copy it.'))

  const row = (label: string, hint: string, on: boolean, key: 'open' | 'code_required' | 'approval') => (
    <div className="flex items-start justify-between gap-4 border-t border-white/[0.06] py-3 first:border-0">
      <div className="min-w-0"><p className="text-sm font-semibold">{label}</p><p className="text-xs text-ink-400">{hint}</p></div>
      <Switch on={on} label={label} onChange={() => put({ [key]: !on }, key, `${label}: ${on ? 'off' : 'on'}`)} />
    </div>
  )

  return (
    <div className="card mt-5 p-5" data-testid="signup-setup">
      <div className="mb-1 flex items-center gap-2 font-bold"><UserPlus size={18} /> Student sign-up</div>
      <p className="text-sm text-ink-300">
        While this is on, the sign-in page shows "New student? Create account". Students pick their own username and password, so nobody
        collects emails or shares passwords. Turn it off once everyone has joined.
      </p>
      <div className="mt-3">
        {row('Allow sign-up', s.open ? 'On: the sign-in page shows the link.' : 'Off: only trainers can add students.', s.open, 'open')}
        {row('Join code required', 'Students type the code you give them in class.', s.code_required, 'code_required')}
        {s.code_required && (
          <div className="flex flex-wrap items-end gap-2 pb-3">
            <div className="min-w-0 flex-1">
              <label className="label" htmlFor="signup-code">Join code</label>
              <input id="signup-code" className="input font-mono tracking-widest uppercase" maxLength={20} value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            </div>
            <button type="button" className="btn-ghost" onClick={copy} aria-label="Copy join code"><Copy size={16} /></button>
            <button type="button" className="btn-ghost" onClick={() => put({ code: 'new' }, 'new', 'New join code made. The old one stops working.')} disabled={save.isPending}>
              <Busy busy={busy('new')} text="Making…" icon={<RefreshCw size={15} />}>New code</Busy>
            </button>
            {code !== s.code && (
              <button type="button" className="btn-primary" onClick={() => put({ code }, 'code', 'Join code saved')} disabled={save.isPending || code.length < 4}>
                <Busy busy={busy('code')} text="Saving…" icon={<Save size={15} />}>Save code</Busy>
              </button>
            )}
          </div>
        )}
        {row('New accounts need approval', s.approval ? 'A trainer approves each new student before they see anything.' : 'New students start right away (listed as "Self sign-up" in People).', s.approval, 'approval')}
      </div>
      <div className="mt-2 border-t border-white/[0.06] pt-3">
        <p className="label">Fields offered</p>
        <div className="flex flex-wrap gap-2">
          {TRACKS.map((t) => <button key={t.id} type="button" aria-pressed={tracks.includes(t.id)} className={chip(tracks.includes(t.id))} onClick={() => setTracks(flip(tracks, t.id))}>{t.title}</button>)}
        </div>
        <p className="label mt-3">Batches offered</p>
        <div className="flex flex-wrap gap-2">
          {BATCHES.map((b) => <button key={b} type="button" aria-pressed={batches.includes(b)} className={chip(batches.includes(b))} onClick={() => setBatches(flip(batches, b))}>{batchLabel(b)}</button>)}
        </div>
        {offerChanged && (
          <button type="button" className="btn-primary mt-4" onClick={() => put({ tracks, batches }, 'offer', 'Saved what the form offers')} disabled={save.isPending || !tracks.length || !batches.length}>
            <Busy busy={busy('offer')} text="Saving…" icon={<Save size={16} />}>Save fields and batches</Busy>
          </button>
        )}
      </div>
    </div>
  )
}
