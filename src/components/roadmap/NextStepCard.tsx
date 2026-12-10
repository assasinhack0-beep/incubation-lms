import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowRight, Clock, Lock, MessageSquareWarning, PartyPopper, Play } from 'lucide-react'
import type { TrackMeta } from '../../content'
import type { NextStep } from '../../lib/nextStep'
import { taskHref } from '../../lib/nextStep'

const TITLE = { fix: 'Fix this first', task: 'Your next step', waiting: 'Waiting for review', finished: 'Roadmap complete' } as const

/** The one thing to do next (Duolingo "start" node / Coursera "resume"), plus what it unlocks. */
export function NextStepCard({ step, meta, base = '/app' }: { step: NextStep; meta: TrackMeta; base?: string }) {
  const { kind, level: l, task, pos, left, unlocks, moreFixes } = step
  const fix = kind === 'fix'
  const Icon = fix ? MessageSquareWarning : kind === 'waiting' ? Clock : kind === 'finished' ? PartyPopper : Play
  const accent = fix ? 'var(--color-rose-500)' : kind === 'waiting' ? 'var(--color-amber-500)' : meta.from
  const tone = fix ? 'text-rose-300' : kind === 'waiting' ? 'text-amber-300' : 'text-violet-200'
  return (
    <motion.section
      data-testid="next-step"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="card relative mt-5 overflow-hidden border-l-4 p-4 sm:p-5"
      style={{ borderLeftColor: accent }}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-paper" style={{ background: accent }}>
          <Icon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className={`font-mono text-[11px] font-medium tracking-wider uppercase ${tone}`}>{TITLE[kind]}</div>
          {task ? (
            <>
              <h2 className="mt-0.5 text-xl leading-snug font-semibold">{task.title}</h2>
              <div className="mt-1 text-xs text-ink-300">
                Level {l.level.number} · Task {pos} of {l.total} · <span className="font-mono font-medium text-amber-300">+{task.xp} XP</span>
              </div>
            </>
          ) : kind === 'waiting' ? (
            <p className="mt-0.5 text-sm text-ink-200">All open tasks in Level {l.level.number} are with your trainer. You will get a notification when they are reviewed.</p>
          ) : (
            <p className="mt-0.5 text-sm text-ink-200">Every level is done. Keep your outreach going and help a classmate.</p>
          )}
        </div>
      </div>
      {task && (
        <Link to={taskHref(base, l, task)} className="btn-primary mt-4 w-full justify-center sm:w-auto" style={fix ? { background: accent, color: '#F7F3EC' } : undefined}>
          {fix ? 'See trainer feedback' : pos === 1 && l.done === 0 ? 'Start' : 'Continue'} <ArrowRight size={16} />
        </Link>
      )}
      {moreFixes.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 border-t border-white/[0.06] pt-3">
          {moreFixes.map((f) => (
            <li key={f.task.id}>
              <Link to={taskHref(base, f.level, f.task)} className="text-sm text-rose-100 hover:underline">Also needs changes: Level {f.level.level.number} · {f.task.title} →</Link>
            </li>
          ))}
        </ul>
      )}
      {unlocks && left > 0 && (
        <div data-testid="unlocks-next" className="mt-4 flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2 text-xs text-ink-300">
          <Lock size={13} className="shrink-0 text-ink-400" />
          <span>
            <b className="text-white">{left} {left === 1 ? 'task' : 'tasks'}</b> left to unlock <b className="text-white">Level {unlocks.level.number}: {unlocks.level.title}</b>
          </span>
        </div>
      )}
    </motion.section>
  )
}
