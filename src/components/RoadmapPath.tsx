import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { Check, Lock, Clock, Sparkles, Hammer, Briefcase, Megaphone, BookOpen, Gift } from 'lucide-react'
import type { LevelKind } from '../content'
import type { LevelState, TrackState } from '../lib/progress'
import type { TrackMeta } from '../content'
import { ProgressBar, cx } from './ui'

export const KIND: Record<LevelKind, { label: string; icon: typeof BookOpen; color: string }> = {
  foundation: { label: 'Learn', icon: BookOpen, color: '#60a5fa' },
  build: { label: 'Build', icon: Hammer, color: '#f59e0b' },
  ai: { label: 'AI skills', icon: Sparkles, color: '#a78bfa' },
  career: { label: 'Career', icon: Briefcase, color: '#34d399' },
  outreach: { label: 'Outreach', icon: Megaphone, color: '#f472b6' },
  bonus: { label: 'Bonus', icon: Gift, color: '#fb923c' },
}

export function KindChip({ kind }: { kind: LevelKind }) {
  const k = KIND[kind]
  return (
    <span className="chip" style={{ background: `${k.color}1f`, color: k.color }}>
      <k.icon size={11} /> {k.label}
    </span>
  )
}

export function RoadmapPath({ state, meta, hrefFor, viewAll }: { state: TrackState; meta: TrackMeta; hrefFor: (l: LevelState) => string; viewAll?: boolean }) {
  return (
    <ol className="relative">
      {state.levels.map((l, i) => (
        <LevelNode key={l.level.id} l={l} i={i} last={i === state.levels.length - 1} meta={meta} href={hrefFor(l)} viewAll={viewAll} />
      ))}
    </ol>
  )
}

function LevelNode({ l, i, last, meta, href, viewAll }: { l: LevelState; i: number; last: boolean; meta: TrackMeta; href: string; viewAll?: boolean }) {
  const locked = !l.unlocked && !viewAll
  const Body = (
    <motion.div
      whileHover={locked ? undefined : { y: -2 }}
      className={cx(
        'card group relative flex-1 overflow-hidden p-4 transition sm:p-5',
        locked ? 'opacity-55' : 'hover:border-white/15',
        l.current && 'border-violet-400/40 shadow-[0_0_0_1px_rgba(139,92,246,0.25),0_20px_50px_-20px_rgba(139,92,246,0.5)]',
      )}
    >
      {l.current && <div className="shimmer pointer-events-none absolute inset-0" />}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold tracking-wider text-ink-400 uppercase">Level {l.level.number}</span>
        <KindChip kind={l.level.kind} />
        {l.current && <span className="chip bg-violet-500/20 text-violet-200">▶ You are here</span>}
        {l.pending > 0 && <span className="chip bg-amber-400/15 text-amber-300"><Clock size={11} /> {l.pending} in review</span>}
        {l.changes > 0 && <span className="chip bg-rose-500/15 text-rose-300">{l.changes} needs changes</span>}
      </div>
      <h3 className="mt-1.5 text-base font-bold sm:text-lg">{l.level.title}</h3>
      <p className="mt-1 line-clamp-2 text-sm text-ink-300">{l.level.goal}</p>
      <div className="mt-3 flex items-center gap-3">
        <ProgressBar pct={l.pct} from={meta.from} to={meta.to} height={6} />
        <span className="shrink-0 text-xs font-semibold text-ink-300 tabular-nums">{l.done}/{l.total}</span>
      </div>
      <div className="mt-2 text-xs text-ink-400">⏱ {l.level.duration}</div>
      {locked && (
        <div className="absolute inset-0 grid place-items-center bg-ink-900/30 opacity-0 backdrop-blur-[1px] transition group-hover:opacity-100">
          <span className="chip bg-ink-900/90 text-ink-200"><Lock size={11} /> Finish level {l.level.number - 1} to unlock</span>
        </div>
      )}
    </motion.div>
  )

  return (
    <motion.li
      className="relative flex gap-4 pb-5 sm:gap-6"
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: Math.min(i * 0.04, 0.6), type: 'spring', damping: 22 }}
    >
      {/* Connector */}
      {!last && (
        <div className="absolute top-12 bottom-0 left-[23px] w-[3px] overflow-hidden rounded-full bg-white/[0.06] sm:left-[27px]">
          <motion.div
            className="w-full"
            style={{ background: `linear-gradient(${meta.from}, ${meta.to})` }}
            initial={{ height: 0 }}
            animate={{ height: l.complete ? '100%' : '0%' }}
            transition={{ duration: 0.8, delay: Math.min(i * 0.05, 0.7) }}
          />
        </div>
      )}
      {/* Node */}
      <div className="relative z-10 shrink-0 self-start pt-1">
        {l.current && (
          <motion.span
            className="absolute top-1 left-0 h-12 w-12 rounded-2xl sm:h-14 sm:w-14"
            style={{ background: meta.from }}
            animate={{ scale: [1, 1.35, 1], opacity: [0.5, 0, 0.5] }}
            transition={{ duration: 2, repeat: Infinity }}
          />
        )}
        <div
          className={cx(
            'relative grid h-12 w-12 place-items-center rounded-2xl text-sm font-extrabold sm:h-14 sm:w-14',
            l.complete ? 'text-white' : l.unlocked ? 'bg-ink-700 text-white ring-2 ring-violet-400/50' : 'bg-ink-800 text-ink-500',
          )}
          style={l.complete ? { background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` } : undefined}
        >
          {l.complete ? (
            <motion.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', delay: 0.2 }}>
              <Check size={22} strokeWidth={3} />
            </motion.span>
          ) : l.unlocked ? (
            l.level.number
          ) : (
            <Lock size={18} />
          )}
        </div>
      </div>
      {locked ? <div className="flex-1">{Body}</div> : <Link to={href} className="flex-1">{Body}</Link>}
    </motion.li>
  )
}
