import { useState } from 'react'
import { toast } from 'sonner'
import { Award, RefreshCw, ShieldX } from 'lucide-react'
import { Modal } from '../../../components/ui'
import { Err, Form, FormError } from '../../../components/Form'
import { CertPreview } from '../../../components/certificate/CertPreview'
import { CertActions } from '../../../components/certificate/CertActions'
import { useIssueCertificate, useReissueCertificate, useRevokeCertificate } from '../../../lib/queries/certificates'
import { errorMessage } from '../../../lib/errors'
import { pkDay } from '../../../lib/attendance'
import type { Certificate, CertListRow } from '../../../lib/types'
import type { CertAction } from './IssuedList'
import { Busy } from '../../../components/Busy'

export type Dialog = { kind: 'issue'; row: CertListRow } | { kind: CertAction; cert: Certificate } | null

/** Optional start-date fix (e.g. a student who began before the app). */
function StartDate({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">Start date <span className="text-ink-400">(optional)</span></span>
      <input id="cert-start" type="date" className="input" max={pkDay()} value={value} onChange={(e) => onChange(e.target.value)} />
      <Err for="cert-start" />
      <span className="mt-1 block text-xs text-ink-400">{hint}</span>
    </label>
  )
}

export function CertDialogs({ dialog, nameNow, onClose }: { dialog: Dialog; nameNow: Map<string, string>; onClose: () => void }) {
  const issue = useIssueCertificate()
  const reissue = useReissueCertificate()
  const revoke = useRevokeCertificate()
  const [start, setStart] = useState('')
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string>()
  const close = () => { setStart(''); setReason(''); setErr(undefined); onClose() }
  const done = (msg: string) => () => { toast.success(msg); close() }
  const fail = (e: unknown) => setErr(errorMessage(e))

  if (!dialog) return null
  if (dialog.kind === 'issue') {
    const r = dialog.row
    return (
      <Modal open onClose={close} title={`Issue certificate: ${r.full_name}`}>
        <Form className="space-y-4" onSubmit={(e) => { e.preventDefault(); issue.mutate({ studentId: r.id, started: start }, { onSuccess: done(`Certificate issued to ${r.full_name}`), onError: fail }) }}>
          <p className="text-sm text-ink-300">{r.full_name} finished all {r.levels} levels. The certificate uses the name on their profile and the signatories in Settings → Certificates. They get a notification.</p>
          <StartDate value={start} onChange={setStart} hint="Leave empty to use the day they joined the app." />
          <FormError text={err} />
          <button className="btn-primary w-full" disabled={issue.isPending}><Busy busy={issue.isPending} text="Issuing…" icon={<Award size={16} />}>Issue certificate</Busy></button>
        </Form>
      </Modal>
    )
  }
  const c = dialog.cert
  if (dialog.kind === 'view') {
    return (
      <Modal open onClose={close} title={`${c.full_name} · ${c.id}`} wide>
        <CertPreview cert={c} />
        <div className="mt-4"><CertActions cert={c} compact linkedIn={false} /></div>
      </Modal>
    )
  }
  if (dialog.kind === 'reissue') {
    const now = c.student_id ? nameNow.get(c.student_id) : undefined
    return (
      <Modal open onClose={close} title={`Re-issue ${c.id}`}>
        <Form className="space-y-4" onSubmit={(e) => { e.preventDefault(); reissue.mutate({ id: c.id, started: start }, { onSuccess: done('Certificate re-issued'), onError: fail }) }}>
          <p className="text-sm text-ink-300">
            Same ID and verify link. The name, signatories and organisation are refreshed from today’s profile and settings.
            {now && now !== c.full_name ? <> The name changes from <b>{c.full_name}</b> to <b>{now}</b>.</> : <> The name stays <b>{c.full_name}</b>; correct it in People first if needed.</>}
          </p>
          <StartDate value={start} onChange={setStart} hint={`Currently ${c.started_on}. Leave empty to keep it.`} />
          <FormError text={err} />
          <button className="btn-primary w-full" disabled={reissue.isPending}><Busy busy={reissue.isPending} text="Re-issuing…" icon={<RefreshCw size={16} />}>Re-issue</Busy></button>
        </Form>
      </Modal>
    )
  }
  return (
    <Modal open onClose={close} title={`Revoke ${c.id}`}>
      <Form className="space-y-4" onSubmit={(e) => { e.preventDefault(); revoke.mutate({ id: c.id, reason }, { onSuccess: done('Certificate revoked'), onError: fail }) }}>
        <p className="text-sm text-ink-300">The verify page will show <b>Revoked</b> for {c.full_name}’s certificate. This cannot be undone; you can issue a new one later.</p>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Reason</span>
          <textarea id="cert-reason" className="input min-h-24" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          <Err for="cert-reason" />
        </label>
        <FormError text={err} />
        <button className="btn-primary w-full bg-rose-600" disabled={revoke.isPending}><Busy busy={revoke.isPending} text="Revoking…" icon={<ShieldX size={16} />}>Revoke certificate</Busy></button>
      </Form>
    </Modal>
  )
}
