import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { m } from 'motion/react'
import { ExternalLink, LocateFixed, MapPin, Save } from 'lucide-react'
import { useAdminSettings, useBatchSchedules, useSaveSettings } from '../../../lib/queries'
import { WEEKDAYS, getBestPosition } from '../../../lib/attendance'
import { errorMessage } from '../../../lib/supabase'
import { cx } from '../../../components/ui'
import { Busy } from '../../../components/Busy'

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')

/** Where and when students may mark attendance. */
export function AttendanceSetup() {
  const q = useAdminSettings()
  const save = useSaveSettings()
  // Once the batch-schedules SQL has run, times and days live per batch (BatchScheduleSetup).
  const legacy = useBatchSchedules().data === null
  const [place, setPlace] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [radius, setRadius] = useState('150')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [late, setLate] = useState('')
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
    setLate(hhmm(s.att_late_after ?? null))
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
    if (!legacy) {
      return save.mutate({ att_place: place.trim() || null, att_lat: la, att_lng: lo, att_radius_m: r },
        { onSuccess: () => toast.success('Attendance location saved'), onError: (e) => toast.error(errorMessage(e)) })
    }
    if (start && end && start >= end) return toast.error('The opening time must be before the closing time.')
    if (late && ((start && late < start) || (end && late > end))) return toast.error('“Late after” must be between the opening and closing time.')
    if (!days.length) return toast.error('Pick at least one class day.')
    save.mutate(
      { att_place: place.trim() || null, att_lat: la, att_lng: lo, att_radius_m: r, att_start: start || null, att_end: end || null, att_days: [...days].sort(), ...(q.data && 'att_late_after' in q.data ? { att_late_after: late || null } : {}) },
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
          {locating ? <m.span animate={{ scale: [1, 1.3, 1] }} transition={{ duration: 1, repeat: Infinity }}><LocateFixed size={16} /></m.span> : <LocateFixed size={16} />}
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

      <div className="mt-4"><label className="label" htmlFor="att-radius">Radius (m)</label><input id="att-radius" className="input sm:w-48" type="number" min={20} max={2000} value={radius} onChange={(e) => setRadius(e.target.value)} aria-describedby="att-radius-hint" /></div>
      <p id="att-radius-hint" className="mt-1.5 text-xs text-ink-400">
        Students must be within this distance of the center. A location reading is accepted if it is accurate to ±{Math.max(Number(radius) || 0, 100)} m or better (the radius, at least 100 m), so laptops on Wi-Fi location still work.
      </p>
      {Number(radius) > 0 && Number(radius) < 100 && (
        <p role="alert" data-testid="radius-warning" className="mt-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          A radius under 100 m is smaller than a typical location reading (phones ±10–30 m, laptops ±50–100 m). Students standing at the edge of the center may be refused as too far away. 150 m is a safe choice.
        </p>
      )}
      {legacy && <>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div><label className="label" htmlFor="att-start">Opens (optional)</label><input id="att-start" className="input" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><label className="label" htmlFor="att-end">Closes (optional)</label><input id="att-end" className="input" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
      </div>
      <div className="mt-3"><label className="label" htmlFor="att-late">Late after (optional)</label><input id="att-late" className="input sm:w-48" type="time" value={late} onChange={(e) => setLate(e.target.value)} /></div>
      <p className="mt-1.5 text-xs text-ink-400">Times are Pakistan time. Leave opening and closing empty to allow marking all day. Marking after “Late after” counts as late; 4 lates in a month shows a “Late comer” badge.</p>

      <div className="label mt-4">Class days</div>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map(([d, l]) => (
          <button key={d} type="button" onClick={() => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))} className={cx('rounded-lg border px-3 py-1.5 text-sm font-semibold', days.includes(d) ? 'border-violet-400/50 bg-violet-500/20 text-white' : 'border-white/10 text-ink-400')} aria-pressed={days.includes(d)}>
            {l}
          </button>
        ))}
      </div>
      </>}

      <button className="btn-primary mt-5" onClick={submit} disabled={save.isPending}><Busy busy={save.isPending} text="Saving…" icon={<Save size={16} />}>Save attendance settings</Busy></button>
      {q.data?.att_since && <p className="mt-2 text-xs text-ink-400">Attendance counted since {q.data.att_since}.</p>}
    </div>
  )
}
