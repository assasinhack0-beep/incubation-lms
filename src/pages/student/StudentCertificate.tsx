import { useEffect } from 'react'
import { Award, ShieldAlert } from 'lucide-react'
import { useMe } from '../../auth/AuthProvider'
import { useStudentTrack } from '../../lib/useStudentTrack'
import { useClaimCertificate, useMyCertificates } from '../../lib/queries/certificates'
import { PageHeader } from '../../components/Layout'
import { PageLoader } from '../../components/ui'
import { useTitle } from '../../lib/useTitle'
import { throwIfFailed } from '../../lib/errors'
import { CertPreview } from '../../components/certificate/CertPreview'
import { CertActions } from '../../components/certificate/CertActions'
import { LockedCertificate } from '../../components/certificate/LockedCertificate'
import { longDate, longPkDate } from '../../lib/certLinks'

export default function StudentCertificate() {
  useTitle('Certificate')
  const me = useMe()
  const s = useStudentTrack(me.id, me.track_id)
  const certs = useMyCertificates(me.id)
  const claim = useClaimCertificate(me.id)
  throwIfFailed(s.error ?? (certs.data ? null : certs.error))
  const finished = !!s.state && s.state.levels.length > 0 && s.state.levels.every((l) => l.complete)
  const live = certs.data?.find((c) => !c.revoked_at && c.track_id === me.track_id)
  const revoked = certs.data?.find((c) => c.revoked_at && c.track_id === me.track_id)

  // Finished before certificates existed (or the automatic issue was missed): ask once.
  const ask = finished && certs.isSuccess && !live && !revoked && claim.isIdle
  useEffect(() => { if (ask) claim.mutate() }, [ask, claim])

  if (s.loading || certs.isLoading || !s.state || !s.meta) return <PageLoader />

  if (live) {
    return (
      <div>
        <PageHeader title="Your certificate" subtitle={`${live.track_title}. Completed ${longDate(live.completed_on)}.`}>
          <CertActions cert={live} />
        </PageHeader>
        <CertPreview cert={live} className="mx-auto max-w-4xl" />
        <p className="mt-4 text-center text-xs text-ink-400">
          Certificate ID <b className="font-mono text-ink-200" data-testid="cert-id">{live.id}</b> · issued {longPkDate(live.issued_at)}
          {live.reissued_at && ` · updated ${longPkDate(live.reissued_at)}`}. Anyone can check it with the QR code or the verify link.
        </p>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="card mx-auto mt-6 max-w-lg p-8 text-center" data-testid="cert-waiting">
        {revoked ? <ShieldAlert size={36} className="mx-auto text-rose-300" /> : <Award size={36} className="mx-auto text-amber-300" />}
        <h1 className="mt-4 text-2xl font-semibold">{revoked ? 'Your certificate was withdrawn' : 'You finished the roadmap'}</h1>
        <p className="mt-2 text-sm text-ink-300">
          {revoked
            ? `Reason: ${revoked.revoke_reason}. Talk to your trainer; they can issue a new one.`
            : claim.isPending ? 'Preparing your certificate…' : 'Your trainer will issue your certificate soon. You will get a notification.'}
        </p>
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="Certificate" subtitle="A certificate of completion with a QR code anyone can check. Finish your roadmap to unlock it." />
      <LockedCertificate state={s.state} trackTitle={s.meta.title} name={me.full_name} from={s.meta.from} to={s.meta.to} />
    </div>
  )
}
