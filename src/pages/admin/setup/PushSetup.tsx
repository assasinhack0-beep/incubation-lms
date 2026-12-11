import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { BellRing, Copy, KeyRound, RefreshCw, TriangleAlert } from 'lucide-react'
import { useAdminSettings, usePushStatus, useSaveSettings } from '../../../lib/queries'
import { bytesToB64u } from '../../../lib/pwa'
import { errorMessage } from '../../../lib/supabase'
import { Modal, cx } from '../../../components/ui'
import { Busy } from '../../../components/Busy'

/** VAPID keys (made in this browser) and delivery status for Web Push. */
export function PushSetup() {
  const q = useAdminSettings()
  const status = usePushStatus(!!q.data?.vapid_public_key)
  const save = useSaveSettings()
  const [subject, setSubject] = useState('')
  const [secret, setSecret] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => { setSubject(q.data?.push_subject?.replace(/^mailto:/, '') ?? '') }, [q.data?.push_subject])

  const generate = async () => {
    setConfirm(false)
    setBusy(true)
    try {
      const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
      const pub = bytesToB64u(await crypto.subtle.exportKey('raw', kp.publicKey))
      const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey)
      await save.mutateAsync({ vapid_public_key: pub, push_subject: subject.trim() ? `mailto:${subject.trim()}` : q.data?.push_subject ?? null })
      setSecret(jwk.d!)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const saveSubject = () => {
    const v = subject.trim()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast.error('Enter a valid email.')
    save.mutate({ push_subject: `mailto:${v}` }, { onSuccess: () => toast.success('Saved'), onError: (e) => toast.error(errorMessage(e)) })
  }

  const s = status.data
  return (
    <div className="card mt-5 p-5">
      <div className="mb-1 flex items-center gap-2 font-bold"><BellRing size={18} /> Push notifications setup</div>
      <p className="mb-4 text-sm text-ink-400">One-time setup. The app makes a key pair: the public half is saved here, the private half goes into Supabase secrets (only you paste it).</p>

      <label className="label" htmlFor="push-subject">Contact email for push services</label>
      <div className="flex gap-2">
        <input id="push-subject" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="you@example.com" />
        {q.data?.vapid_public_key && <button className="btn-ghost" onClick={saveSubject}>Save</button>}
      </div>

      {!q.data?.vapid_public_key ? (
        <button className="btn-primary mt-4" onClick={generate} disabled={busy || !subject.trim()}><Busy busy={busy} text="Generating…" icon={<KeyRound size={16} />}>Generate keys</Busy></button>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Devices', s?.devices], ['People', s?.people], ['Sent (24h)', s?.sent_24h], ['Waiting', s?.waiting],
            ].map(([l, v]) => (
              <div key={l as string} className="rounded-xl bg-white/[0.03] p-3">
                <div className="text-[11px] font-semibold text-ink-400 uppercase">{l}</div>
                <div className="text-lg font-extrabold">{v ?? '–'}</div>
              </div>
            ))}
          </div>
          {s && !s.cron && <p className="mt-3 text-sm text-amber-300">The reminder schedule (pg_cron) is missing. Re-run the attendance/push SQL file.</p>}
          {s?.last_error && (
            <div className="mt-3 flex gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" /> <span><b>Last problem:</b> {s.last_error}</span>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => status.refetch()} disabled={status.isFetching}><RefreshCw size={15} className={cx(status.isFetching && 'animate-spin')} /> Refresh status</button>
            <button className="btn-danger" onClick={() => setConfirm(true)}><KeyRound size={15} /> Generate new keys</button>
          </div>
        </>
      )}

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Generate new keys?">
        <p className="text-sm text-ink-300">Everyone’s devices will re-subscribe automatically the next time they open the app, but until you paste the new private key into Supabase, no notifications will be sent.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setConfirm(false)}>Cancel</button>
          <button className="btn-danger" onClick={generate}>Generate new keys</button>
        </div>
      </Modal>

      <Modal open={!!secret} onClose={() => setSecret(null)} title="Paste this key into Supabase" wide>
        <p className="text-sm text-ink-300">This private key is shown <b>only once</b> and is not saved in the app. Copy it now:</p>
        <div className="mt-3 flex gap-2">
          <code className="input flex-1 overflow-x-auto font-mono text-xs whitespace-nowrap select-all">{secret}</code>
          <button className="btn-primary" onClick={() => navigator.clipboard.writeText(secret ?? '').then(() => toast.success('Copied'))}><Copy size={15} /> Copy</button>
        </div>
        <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm text-ink-200">
          <li>Open <b>supabase.com/dashboard</b> → your <b>incubation-lms</b> project.</li>
          <li>Left menu: <b>Edge Functions</b> → <b>Secrets</b> (Manage secrets).</li>
          <li>Under “Add new secret”: Name <code className="rounded bg-white/10 px-1">VAPID_PRIVATE_KEY</code>, Value: paste the key. Click <b>Save</b>.</li>
          <li>Come back here, turn notifications on in the card above and press <b>Send test</b>.</li>
        </ol>
        <p className="mt-4 text-xs text-ink-400">Lost it before saving? Close this and press “Generate new keys”.</p>
        <button className="btn-primary mt-5 w-full" onClick={() => setSecret(null)}>I pasted it into Supabase</button>
      </Modal>
    </div>
  )
}
