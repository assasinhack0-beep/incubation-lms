import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Copy, RefreshCw, Save, UserPlus } from 'lucide-react'
import { TRACKS, type TrackId } from '../../../content'
import { Switch, cx } from '../../../components/ui'
import { Busy } from '../../../components/Busy'
import { batchLabel } from '../../../lib/perms'
import { errorMessage } from '../../../lib/supabase'
import { useSaveSignupSettings, useSignupSettings, type SignupSettings } from '../../../lib/signup'
import type { Batch } from '../../../lib/types'

const chip = (on: boolean) =>
  cx('rounded-lg border px-3 py-1.5 text-sm font-medium transition', on ? 'border-violet-400/60 bg-violet-500/15 text-ink-100' : 'border-white/10 text-ink-400 hover:bg-white/5')

/** Item 22 + 23 (super admin): students make their own accounts while this is on; the join code decides the batch. */
export function SignupSetup() {
  const q = useSignupSettings(true)
  const save = useSaveSignupSettings()
  const s = q.data
  const [codes, setCodes] = useState<Record<Batch, string>>({ boys: '', girls: '' })
  const [tracks, setTracks] = useState<TrackId[]>([])
  const [what, setWhat] = useState('')
  useEffect(() => { if (s) { setCodes({ boys: s.boys_code, girls: s.girls_code }); setTracks(s.tracks) } }, [s])
  if (!s) return null // migration not run yet

  const put = (p: Partial<SignupSettings>, label: string, ok?: string) => {
    setWhat(label)
    save.mutate(p, { onSuccess: () => ok && toast.success(ok), onError: (e) => toast.error(errorMessage(e)) })
  }
  const busy = (label: string) => save.isPending && what === label
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const tracksChanged = [...tracks].sort().join() !== [...s.tracks].sort().join()
  const copy = (b: Batch) => navigator.clipboard?.writeText(s[`${b}_code`]).then(() => toast.success(`${batchLabel(b)} code copied`), () => toast.error('Could not copy. Select the code and copy it.'))

  const row = (label: string, hint: string, on: boolean, key: 'open' | 'approval') => (
    <div className="flex items-start justify-between gap-4 border-t border-white/[0.06] py-3 first:border-0">
      <div className="min-w-0"><p className="text-sm font-semibold">{label}</p><p className="text-xs text-ink-400">{hint}</p></div>
      <Switch on={on} label={label} onChange={() => put({ [key]: !on }, key, `${label}: ${on ? 'off' : 'on'}`)} />
    </div>
  )

  const codeRow = (b: Batch) => {
    const on = s[`${b}_open`], saved = s[`${b}_code`], label = `${batchLabel(b)} code`
    return (
      <div className="border-t border-white/[0.06] py-3" data-testid={`code-${b}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0"><p className="text-sm font-semibold">{label}</p><p className="text-xs text-ink-400">{on ? `Students with this code join the ${batchLabel(b)} batch.` : 'Off: this code does not work.'}</p></div>
          <Switch on={on} label={label} onChange={() => put({ [`${b}_open`]: !on }, `${b}_open`, `${label}: ${on ? 'off' : 'on'}`)} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`code-${b}-input`}>{label}</label>
          <input id={`code-${b}-input`} className="input min-w-0 flex-1 font-mono tracking-widest uppercase" maxLength={20} value={codes[b]} disabled={!on}
            onChange={(e) => setCodes({ ...codes, [b]: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
          <button type="button" className="btn-ghost" onClick={() => copy(b)} aria-label={`Copy ${label}`}><Copy size={16} /></button>
          <button type="button" className="btn-ghost" onClick={() => put({ [`${b}_code`]: 'new' }, `${b}_new`, `New ${label} made. The old one stops working.`)} disabled={save.isPending}>
            <Busy busy={busy(`${b}_new`)} text="Making…" icon={<RefreshCw size={15} />}>New code</Busy>
          </button>
          {codes[b] !== saved && (
            <button type="button" className="btn-primary" onClick={() => put({ [`${b}_code`]: codes[b] }, `${b}_code`, `${label} saved`)} disabled={save.isPending || codes[b].length < 4}>
              <Busy busy={busy(`${b}_code`)} text="Saving…" icon={<Save size={15} />}>Save code</Busy>
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="card mt-5 p-5" data-testid="signup-setup">
      <div className="mb-1 flex items-center gap-2 font-bold"><UserPlus size={18} /> Student sign-up</div>
      <p className="text-sm text-ink-300">
        While this is on, the sign-in page shows "New student? Create account". Students pick their own username and password, so nobody
        collects emails or shares passwords. Give each batch its own code: the code decides Boys or Girls, students do not choose. Turn it
        off once everyone has joined.
      </p>
      <div className="mt-3">
        {row('Allow sign-up', s.open ? 'On: the sign-in page shows the link.' : 'Off: only trainers can add students.', s.open, 'open')}
        {codeRow('boys')}
        {codeRow('girls')}
        {row('New accounts need approval', s.approval ? 'A trainer of that batch approves each new student before they see anything.' : 'New students start right away (listed as "Self sign-up" in People).', s.approval, 'approval')}
      </div>
      <div className="mt-2 border-t border-white/[0.06] pt-3">
        <p className="label">Fields offered</p>
        <div className="flex flex-wrap gap-2">
          {TRACKS.map((t) => <button key={t.id} type="button" aria-pressed={tracks.includes(t.id)} className={chip(tracks.includes(t.id))} onClick={() => setTracks(flip(tracks, t.id))}>{t.title}</button>)}
        </div>
        {tracksChanged && (
          <button type="button" className="btn-primary mt-4" onClick={() => put({ tracks }, 'tracks', 'Saved the fields offered')} disabled={save.isPending || !tracks.length}>
            <Busy busy={busy('tracks')} text="Saving…" icon={<Save size={16} />}>Save fields</Busy>
          </button>
        )}
      </div>
    </div>
  )
}
