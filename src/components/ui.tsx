import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, AnimatePresence, motion, useInView, useMotionValue, useTransform } from 'motion/react'
import { X, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { TRACK_BY_ID, type TrackId } from '../content'
import { useAvatarUrl } from '../lib/queries/avatar'

export const cx = clsx

/** Number that counts up when it changes. */
export function AnimatedNumber({ value, className, suffix = '' }: { value: number; className?: string; suffix?: string }) {
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => `${Math.round(v).toLocaleString()}${suffix}`)
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  useEffect(() => {
    if (!inView) return
    const c = animate(mv, value, { duration: 1.1, ease: [0.16, 1, 0.3, 1] })
    return c.stop
  }, [value, inView, mv])
  return <motion.span ref={ref} className={className}>{text}</motion.span>
}

/** Circular progress with animated stroke and gradient. */
export function ProgressRing({
  pct, size = 120, stroke = 10, from = '#8b5cf6', to = '#22d3ee', children,
}: { pct: number; size?: number; stroke?: number; from?: string; to?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const id = useRef(`g${Math.random().toString(36).slice(2)}`).current
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} stroke={`url(#${id})`} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - Math.min(1, Math.max(0, pct))) }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}

export function ProgressBar({ pct, from = '#8b5cf6', to = '#22d3ee', className, height = 8 }: { pct: number; from?: string; to?: string; className?: string; height?: number }) {
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-white/[0.06]', className)} style={{ height }}>
      <motion.div
        className="relative h-full rounded-full"
        style={{ background: `linear-gradient(90deg, ${from}, ${to})` }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.round(Math.min(1, pct) * 100)}%` }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      >
        {pct > 0 && pct < 1 && <div className="shimmer absolute inset-0" />}
      </motion.div>
    </div>
  )
}

/** Photo when the person has one (id + version), otherwise initials on a gradient. */
export function Avatar({ name, size = 36, from = '#8b5cf6', to = '#22d3ee', id, v }: { name: string; size?: number; from?: string; to?: string; id?: string; v?: number | null }) {
  const photo = useAvatarUrl(id, v).data
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
  if (photo && v) return <img src={photo} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full font-bold text-white shadow-inner"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${from}, ${to})` }}
    >
      {initials || '?'}
    </div>
  )
}

export function TrackBadge({ id, className }: { id: TrackId | null | undefined; className?: string }) {
  if (!id) return <span className={cx('chip bg-white/5 text-ink-300', className)}>No field</span>
  const t = TRACK_BY_ID[id]
  return (
    <span className={cx('chip text-white', className)} style={{ background: `linear-gradient(90deg, ${t.from}55, ${t.to}55)` }}>
      <span>{t.emoji}</span> {t.short}
    </span>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('animate-spin', className)} size={18} />
}

export function PageLoader() {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <motion.div
        className="h-12 w-12 rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-400"
        animate={{ rotate: [0, 90, 180, 270, 360], borderRadius: ['20%', '50%', '20%', '50%', '20%'] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
      />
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
        <motion.div className="fixed inset-0 z-50 grid place-items-end bg-black/60 backdrop-blur-sm sm:place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={cx('card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-6 shadow-2xl sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 className="text-lg font-bold">{title}</h2>
              <button className="rounded-lg p-1.5 text-ink-300 hover:bg-white/10" onClick={onClose} aria-label="Close"><X size={18} /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/5 text-3xl">{icon}</div>
      <h3 className="font-bold">{title}</h3>
      {text && <p className="max-w-sm text-sm text-ink-300">{text}</p>}
      {children}
    </motion.div>
  )
}

export function StatCard({ label, value, icon, suffix, accent = '#8b5cf6', delay = 0 }: { label: string; value: number; icon: ReactNode; suffix?: string; accent?: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }}
      className="card relative overflow-hidden p-4"
    >
      <div className="absolute -top-8 -right-8 h-24 w-24 rounded-full opacity-20 blur-2xl" style={{ background: accent }} />
      <div className="flex items-center gap-2 text-xs font-semibold text-ink-300 uppercase"><span style={{ color: accent }}>{icon}</span>{label}</div>
      <div className="mt-2 text-2xl font-extrabold"><AnimatedNumber value={value} suffix={suffix} /></div>
    </motion.div>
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
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition', on ? 'bg-violet-500' : 'bg-white/10')}
    >
      <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow', on ? 'right-0.5' : 'left-0.5')} />
    </button>
  )
}
