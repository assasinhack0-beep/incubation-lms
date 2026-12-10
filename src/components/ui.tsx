import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { AlertTriangle, BarChart3, CheckCircle2, Compass, EyeOff, GraduationCap, Loader2, MapPin, PauseCircle, ScrollText, Search, Users, Wrench, X } from 'lucide-react'
import clsx from 'clsx'
import { TRACK_BY_ID, type TrackId } from '../content'
import { useAvatarUrl } from '../lib/queries/avatar'
import { TRACK_ICON } from './trackIcon'

export const cx = clsx

/** Number that counts up once when it first scrolls into view (plain rAF, no animation library). */
export function AnimatedNumber({ value, className, suffix = '' }: { value: number; className?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(0)
  const fmt = (v: number) => `${Math.round(v).toLocaleString()}${suffix}`
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const from = shown.current
    if (from === value || matchMedia('(prefers-reduced-motion: reduce)').matches) { shown.current = value; el.textContent = fmt(value); return }
    let raf = 0, start = 0
    const step = (t: number) => {
      start ||= t
      const k = Math.min(1, (t - start) / 900), e = 1 - (1 - k) ** 4
      shown.current = from + (value - from) * e
      el.textContent = fmt(shown.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { io.disconnect(); raf = requestAnimationFrame(step) } })
    io.observe(el)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [value, suffix])
  return <span ref={ref} className={className}>{fmt(shown.current)}</span>
}

/** Circular progress with an animated solid stroke. */
export function ProgressRing({
  pct, size = 120, stroke = 10, from = '#8b5cf6', to = '#22d3ee', children,
}: { pct: number; size?: number; stroke?: number; from?: string; to?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  void to // kept in the signature for callers; the theme uses solid fills
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-white)" strokeOpacity={0.1} strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2} cy={size / 2} r={r} stroke={from} strokeWidth={stroke} fill="none" strokeLinecap="butt"
          strokeDasharray={c} className="anim-ring"
          style={{ strokeDashoffset: c * (1 - Math.min(1, Math.max(0, pct))), '--ring-c': c } as React.CSSProperties}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}

export function ProgressBar({ pct, from = '#8b5cf6', to = '#22d3ee', className, height = 8 }: { pct: number; from?: string; to?: string; className?: string; height?: number }) {
  return (
    <div className={cx('w-full overflow-hidden rounded-sm bg-white/[0.1]', className)} style={{ height }} data-to={to}>
      <div className="anim-grow-x h-full rounded-sm" style={{ background: from, width: `${Math.round(Math.min(1, pct) * 100)}%` }} />
    </div>
  )
}

/** Photo when the person has one (id + version), otherwise initials on the field colour. */
export function Avatar({ name, size = 36, from = '#1E3A8A', id, v }: { name: string; size?: number; from?: string; to?: string; id?: string; v?: number | null }) {
  const photo = useAvatarUrl(id, v).data
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
  if (photo && v) return <img src={photo} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full font-semibold text-paper"
      style={{ width: size, height: size, fontSize: size * 0.38, background: from }}
    >
      {initials || '?'}
    </div>
  )
}

export function TrackBadge({ id, className }: { id: TrackId | null | undefined; className?: string }) {
  if (!id) return <span className={cx('chip bg-white/5 text-ink-300', className)}>No field</span>
  const t = TRACK_BY_ID[id], Icon = TRACK_ICON[id]
  return (
    <span className={cx('chip text-paper', className)} style={{ background: t.from }}>
      <Icon size={11} /> {t.short}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('animate-spin', className)} size={18} />
}

export function PageLoader() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <Loader2 className="animate-spin text-violet-300" size={28} aria-label="Loading" />
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <m.div className="fixed inset-0 z-50 grid place-items-end bg-black/55 sm:place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <m.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={cx('card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-6 sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">{title}</h2>
              <button className="rounded-lg p-1.5 text-ink-300 hover:bg-white/10" onClick={onClose} aria-label="Close"><X size={18} /></button>
            </div>
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}

const EMPTY_ICON: Record<string, typeof X> = { compass: Compass, users: Users, search: Search, chart: BarChart3, students: GraduationCap, location: MapPin, warning: AlertTriangle, done: CheckCircle2, log: ScrollText, paused: PauseCircle, hidden: EyeOff, setup: Wrench }

export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  const Mapped = typeof icon === 'string' ? EMPTY_ICON[icon] : undefined
  return (
    <div className="card ajrak flex flex-col items-center gap-3 overflow-hidden px-6 py-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/[0.12] bg-ink-800 text-violet-200">{Mapped ? <Mapped size={24} /> : icon}</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      {text && <p className="max-w-sm text-sm text-ink-300">{text}</p>}
      {children}
    </div>
  )
}

export function StatCard({ label, value, icon, suffix, accent = 'var(--color-violet-300)', delay = 0 }: { label: string; value: number; icon: ReactNode; suffix?: string; accent?: string; delay?: number }) {
  return (
    <div className="card relative overflow-hidden p-4" data-delay={delay}>
      <div className="flex items-center gap-2 font-mono text-[11px] font-medium tracking-wide text-ink-300 uppercase"><span style={{ color: accent }}>{icon}</span>{label}</div>
      <div className="mt-2 font-display text-3xl font-semibold tabular-nums"><AnimatedNumber value={value} suffix={suffix} /></div>
    </div>
  )
}

/** Debounced value helper for search boxes. */
export function useDebounced<T>(value: T, ms = 200) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** Accessible on/off switch. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={(e) => { e.preventDefault(); onChange() }}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition', on ? 'bg-primary' : 'bg-white/15')}
    >
      <m.span layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-paper', on ? 'right-0.5' : 'left-0.5')} />
    </button>
  )
}

/** Inline message under a form field; keeps its space only when there is a message. */
export function FieldError({ id, text }: { id: string; text?: string }) {
  return <p id={id} className={text ? 'mt-1.5 text-xs font-medium text-rose-300' : 'sr-only'} aria-live="polite">{text}</p>
}
