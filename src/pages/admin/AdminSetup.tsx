import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { motion } from 'motion/react'
import { BellRing, Copy, ExternalLink, KeyRound, LocateFixed, MapPin, RefreshCw, Save, TriangleAlert } from 'lucide-react'
import { useAdminSettings, usePushStatus, useSaveSettings } from '../../lib/queries'
import { WEEKDAYS, getBestPosition } from '../../lib/attendance'
import { bytesToB64u } from '../../lib/pwa'
import { errorMessage } from '../../lib/supabase'
import { Modal, Spinner, cx } from '../../components/ui'

/** Trainer-only cards on the Settings page. */
export default function AdminSetup() {
  return (
    <>
      <AttendanceSetup />
      <PushSetup />
    </>
  )
}

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')

function AttendanceSetup() {
  const q = useAdminSettings()
  const save = useSaveSettings()
  const [place, setPlace] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [radius, setRadius] = useState('150')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6])
  const [acc, setAcc] = useState<number | null>(null)
  const [locating, setLocating] = useState(false)

  useEffect(() => {
    const s = q.data
    if (!s) return
    setPlace(s.att_place ?? '')
    setLat(s.att_lat?.toString() ?? '')
    setLng(s.att_lng?.toString() ?? '')
    setRadius(String(s.att_radius_m))
    setStart(hhmm(s.att_start))
    setEnd(hhmm(s.att_end))
    setDays(s.att_days)
  }, [q.data])

  const locate = async () => {
    setLocating(true)
    try {
      const fix = await getBestPosition(15, 20000)
      setLat(fix.lat.toFixed(6))
      setLng(fix.lng.toFixed(6))
      setAcc(Math.round(fix.accuracy))
      toast.success(`Location found (±${Math.round(fix.accuracy)} m). Check it on the map, then Save.`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setLocating(false)
    }
  }

  const submit = () => {
    const la = Number(lat), lo = Number(lng), r = Number(radius)
    if (!lat || !lng || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return toast.error('Set the location first (use “Use my current location”).')
    if (!Number.isInteger(r) || r < 20 || r > 2000) return toast.error('Radius must be a whole number between 20 and 2000 metres.')
    if (start && end && start >= end) return toast.error('The opening time must be before the closing time.')
    if (!days.length) return toast.error('Pick at least one class day.')
    save.mutate(
      { att_place: place.trim() || null, att_lat: la, att_lng: lo, att_radius_m: r, att_start: start || null, att_end: end || null, att_days: [...days].sort() },
      { onSuccess: () => toast.success('Attendance location saved'), onError: (e) => toast.error(errorMessage(e)) },
    )
  }

  if (q.isLoading) return <div className="card mt-5 h-40 skeleton" />
  if (q.error) return <div className="card mt-5 p-5 text-sm text-rose-300">Could not load settings: {errorMessage(q.error)}. Has the attendance SQL been run in Supabase?</div>

  return (
    <div className="card mt-5 p-5">
      <div className="mb-1 flex items-center gap-2 font-bold"><MapPin size={18} /> Attendance location</div>
      <p className="mb-4 text-sm text-ink-400">Stand at the center, tap the button, and save. Students can mark attendance only within the radius. The check runs on the server.</p>

      <label className="label" htmlFor="att-place">Place name</label>
      <input id="att-place" className="input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Incubation Center, 2nd floor" maxLength={80} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={locate} disabled={locating}>
          {locating ? <motion.span animate={{ scale: [1, 1.3, 1] }} transition={{ duration: 1, repeat: Infinity }}><LocateFixed size={16} /></motion.span> : <LocateFixed size={16} />}
          {locating ? 'Finding location…' : 'Use my current location'}
        </button>
        {lat && lng && (
          <a className="btn-ghost" href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Check on map</a>
        )}
        {acc != null && <span className={cx('text-xs', acc > 50 ? 'text-amber-300' : 'text-emerald-300')}>GPS accuracy ±{acc} m{acc > 50 ? ' (try again near a window for a better fix)' : ''}</span>}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="att-lat">Latitude</label><input id="att-lat" className="input" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} /></div>
        <div><label className="label" htmlFor="att-lng">Longitude</label><input id="att-lng" className="input" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} /></div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <div><label className="label" htmlFor="att-radius">Radius (m)</label><input id="att-radius" className="input" type="number" min={20} max={2000} value={radius} onChange={(e) => setRadius(e.target.value)} /></div>
        <div><label className="label" htmlFor="att-start">Opens (optional)</label><input id="att-start" className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label className="label" htmlFor="att-end">Closes (optional)</label><input id="att-end" className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>
      <p className="mt-1.5 text-xs text-ink-400">Times are Pakistan time. Leave both empty to allow marking all day.</p>

      <div className="label mt-4">Class days</div>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map(([d, l]) => (
          <button key={d} type="button" onClick={() => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))} className={cx('rounded-lg border px-3 py-1.5 text-sm font-semibold', days.includes(d) ? 'border-violet-400/50 bg-violet-500/20 text-white' : 'border-white/10 text-ink-400')} aria-pressed={days.includes(d)}>
            {l}
          </button>
        ))}
      </div>

      <button className="btn-primary mt-5" onClick={submit} disabled={save.isPending}>{save.isPending ? <Spinner /> : <Save size={16} />} Save attendance settings</button>
      {q.data?.att_since && <p className="mt-2 text-xs text-ink-400">Attendance counted since {q.data.att_since}.</p>}
    </div>
  )
}

function PushSetup() {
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
        <button className="btn-primary mt-4" onClick={generate} disabled={busy || !subject.trim()}>{busy ? <Spinner /> : <KeyRound size={16} />} Generate keys</button>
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
