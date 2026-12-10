import { useSyncExternalStore } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { Trophy, Unlock } from 'lucide-react'

type Celebration = {
  id: number
  title: string
  subtitle: string
  next?: string
  colors: string[]
}

let current: Celebration | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

// Loaded on first use so the login screen and trainer pages don't download it.
type Confetti = typeof import('canvas-confetti')
let lib: Promise<Confetti> | null = null
const withConfetti = (fn: (c: Confetti) => void) => {
  lib ??= import('canvas-confetti').then((m) => (m as unknown as { default: Confetti }).default ?? (m as unknown as Confetti))
  lib.then(fn).catch(() => { lib = null }) // offline: no confetti this time, try again next time
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function burst(colors: string[] = ['#8b5cf6', '#22d3ee', '#f472b6'], origin = { x: 0.5, y: 0.6 }) {
  if (reduced()) return
  withConfetti((confetti) =>
    confetti({
      particleCount: 40,
      spread: 60,
      startVelocity: 28,
      scalar: 0.8,
      ticks: 120,
      origin,
      colors,
    }),
  )
}

export function celebrateLevel(c: Omit<Celebration, 'id'>) {
  current = { ...c, id: Date.now() }
  emit()
  if (reduced()) return
  withConfetti((confetti) => {
    const end = Date.now() + 900
    const frame = () => {
      confetti({
        particleCount: 6,
        angle: 60,
        spread: 70,
        origin: { x: 0, y: 0.7 },
        colors: c.colors,
      })
      confetti({
        particleCount: 6,
        angle: 120,
        spread: 70,
        origin: { x: 1, y: 0.7 },
        colors: c.colors,
      })
      if (Date.now() < end) requestAnimationFrame(frame)
    }
    frame()
  })
}

function close() {
  current = null
  emit()
}

export function CelebrationHost() {
  const c = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
  return (
    <AnimatePresence>
      {c && (
        <m.div
          key={c.id}
          className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
        >
          <m.div
            className="card ajrak relative w-full max-w-sm overflow-hidden p-8 text-center"
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.97, opacity: 0 }}
            transition={{ type: 'spring', damping: 24, stiffness: 260 }}
            onClick={(e) => e.stopPropagation()}
          >
            <m.div
              className="mx-auto mb-4 grid h-20 w-20 place-items-center rounded-2xl bg-primary text-on-primary"
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', damping: 12, stiffness: 220, delay: 0.1 }}
            >
              <Trophy size={40} />
            </m.div>
            <div className="font-mono text-xs tracking-[0.2em] text-ink-300 uppercase">Level complete</div>
            <h2 className="mt-1 text-3xl font-semibold">{c.title}</h2>
            <p className="mt-2 text-sm text-ink-300">{c.subtitle}</p>
            {c.next && (
              <m.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                className="mt-5 flex items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm font-semibold text-emerald-300"
              >
                <Unlock size={16} /> Unlocked: {c.next}
              </m.div>
            )}
            <button className="btn-primary mt-6 w-full" onClick={close}>
              Keep going
            </button>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}
