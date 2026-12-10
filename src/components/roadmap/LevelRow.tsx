import { Link } from 'react-router-dom'
import { Check, Lock, MapPin } from 'lucide-react'
import type { TrackMeta } from '../../content'
import type { LevelState } from '../../lib/progress'
import { cx } from '../ui'
import { KIND } from './kind'

/** Compact row for finished and upcoming levels: the current level gets all the attention. */
export function LevelRow({ l, meta, href, viewAll, placed, upNext }: { l: LevelState; meta: TrackMeta; href: string; viewAll?: boolean; placed?: boolean; upNext?: boolean }) {
  const locked = !l.unlocked
  const k = KIND[l.level.kind]
  const body = (
    <div className={cx('flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors', locked ? (upNext ? 'border border-dashed border-white/20' : '') : 'hover:bg-white/[0.05]')}>
      <span
        className={cx('relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-lg font-mono text-xs font-semibold', l.complete ? 'text-paper' : locked ? 'border border-white/15 bg-ink-800 text-ink-400' : 'border-2 border-violet-400 bg-ink-800 text-ink-100')}
        style={l.complete ? { background: meta.from } : undefined}
      >
        {l.complete ? <Check size={16} strokeWidth={3} /> : locked ? <Lock size={14} /> : l.level.number}
      </span>
      <div className="min-w-0 flex-1">
        <div className={cx('truncate text-sm font-bold', locked && 'text-ink-300')}>
          <span className="text-ink-400">{l.level.number}.</span> {l.level.title}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-ink-400">
          <k.icon size={11} style={{ color: k.color }} /> {k.label} · {l.complete ? `${l.total} tasks · +${l.xpTotal} XP` : `${l.total} tasks · ${l.level.duration}`}
          {upNext && <span className="font-semibold text-violet-300">· opens after Level {l.level.number - 1}</span>}
          {placed && <MapPin size={11} className="text-sky-300" aria-label="Marked complete when the trainer set the level" />}
        </div>
      </div>
      {!l.complete && !locked && <span className="text-xs font-semibold text-ink-300 tabular-nums">{l.done}/{l.total}</span>}
      {l.pending > 0 && <span className="chip bg-amber-400/15 text-amber-300">{l.pending} in review</span>}
      {l.changes > 0 && <span className="chip bg-rose-500/15 text-rose-300">{l.changes} to fix</span>}
    </div>
  )
  return <li className="relative">{locked && !viewAll ? body : <Link to={href}>{body}</Link>}</li>
}
