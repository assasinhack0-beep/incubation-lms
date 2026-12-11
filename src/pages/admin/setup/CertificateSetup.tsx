import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Award, Eye, Save } from 'lucide-react'
import { useCertSettings, useSaveCertSettings } from '../../../lib/queries/certificates'
import { errorMessage } from '../../../lib/errors'
import { Modal } from '../../../components/ui'
import { CertPreview } from '../../../components/certificate/CertPreview'
import type { Certificate, CertSettings } from '../../../lib/types'
import { CertAssetField } from './CertAssetField'
import { Busy } from '../../../components/Busy'

type Who = 'director' | 'boys' | 'girls'
const WHO: [Who, string, string][] = [
  ['director', 'Head signatory', 'Left. Empty name: the super admin’s name.'],
  ['boys', 'Trainer, Boys batch', 'Right, on Boys batch certificates.'],
  ['girls', 'Trainer, Girls batch', 'Right, on Girls batch certificates.'],
]

/** Sample certificate with the values on screen (not yet saved). */
function sample(s: CertSettings): Certificate {
  return {
    id: 'IC-SAMPL-E2026', student_id: null, full_name: 'Ayesha Siddiqa Khan', track_id: 'web', track_title: 'Web Development',
    started_on: '2026-01-12', completed_on: '2026-11-03', stats: { levels: 9, tasks: 112, xp: 2840, projects: 18 },
    signers: {
      director: { name: s.director_name || 'Super admin', title: s.director_title, sig: s.director_sig, slot: 'director' },
      trainer: s.boys_name ? { name: s.boys_name, title: s.boys_title, sig: s.boys_sig, slot: 'boys' } : null,
    },
    org: { name: s.org_name, line: s.org_line, logo: s.logo_v }, issued_at: new Date().toISOString(), issued_by_name: null,
    version: 1, reissued_at: null, revoked_at: null, revoke_reason: null,
  }
}

/** Settings → Certificates (super admin): organisation, logo, signatories, automatic issue. */
export function CertificateSetup() {
  const q = useCertSettings()
  const save = useSaveCertSettings()
  const [s, setS] = useState<CertSettings | null>(null)
  const [preview, setPreview] = useState(false)
  useEffect(() => { if (q.data) setS(q.data) }, [q.data])
  if (!s) return null // certificates SQL not run yet
  const set = (patch: Partial<CertSettings>) => setS({ ...s, ...patch })
  const text = (k: keyof CertSettings, label: string, max: number, ph?: string) => (
    <div>
      <label className="label" htmlFor={`cert-${k}`}>{label}</label>
      <input id={`cert-${k}`} className="input" maxLength={max} placeholder={ph} value={(s[k] as string | null) ?? ''} onChange={(e) => set({ [k]: e.target.value })} />
    </div>
  )
  const submit = () => save.mutate(s, { onSuccess: () => toast.success('Certificate settings saved'), onError: (e) => toast.error(errorMessage(e)) })

  return (
    <div className="card mt-5 p-5" data-testid="cert-setup">
      <div className="mb-2 flex items-center gap-2 font-bold"><Award size={18} /> Certificates</div>
      <p className="text-sm text-ink-300">
        What every new certificate prints. Issued certificates keep what they were issued with; re-issue one to refresh it.
        Images are shrunk to small PNGs; signatures photographed on white paper get a clear background.
      </p>
      <label className="mt-4 flex items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="h-4 w-4 accent-violet-500" checked={s.auto_issue} onChange={(e) => set({ auto_issue: e.target.checked })} />
        Issue automatically when a student finishes every level
      </label>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {text('org_name', 'Organisation name', 80)}
        {text('org_line', 'Second line (optional)', 120, 'e.g. Lahore, Pakistan')}
      </div>
      <div className="mt-3"><CertAssetField slot="logo" label="Logo" value={s.logo_v} onChange={(v) => set({ logo_v: v })} /></div>
      {WHO.map(([k, label, hint]) => (
        <fieldset key={k} className="mt-4 rounded-xl border border-white/[0.08] p-3">
          <legend className="px-1 text-sm font-semibold">{label}</legend>
          <p className="mb-2 text-xs text-ink-400">{hint}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {text(`${k}_name` as keyof CertSettings, 'Name', 80)}
            {text(`${k}_title` as keyof CertSettings, 'Title', 80)}
            <CertAssetField slot={k} label="Signature" value={s[`${k}_sig`]} onChange={(v) => set({ [`${k}_sig`]: v })} />
          </div>
        </fieldset>
      ))}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-primary" onClick={submit} disabled={save.isPending}><Busy busy={save.isPending} text="Saving…" icon={<Save size={16} />}>Save</Busy></button>
        <button className="btn-ghost" onClick={() => setPreview(true)}><Eye size={16} /> Preview</button>
      </div>
      <Modal open={preview} onClose={() => setPreview(false)} title="Sample certificate" wide>
        {preview && <CertPreview cert={sample(s)} />}
      </Modal>
    </div>
  )
}
