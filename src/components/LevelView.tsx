import { useState, type MouseEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Check, Clock, ExternalLink, Link2, MessageSquareWarning, PenLine, Send, ShieldCheck, Sparkles, Undo2, XCircle } from 'lucide-react'
import type { Task, TrackMeta } from '../content'
import type { LevelState } from '../lib/progress'
import type { ProgressRow } from '../lib/types'
import { useReview, useSaveTask } from '../lib/queries'
import { errorMessage } from '../lib/supabase'
import { KindChip } from './RoadmapPath'
import { useCan } from '../lib/perms'
import { ProgressRing, Spinner, cx } from './ui'
import { burst } from './celebrate'

type Mode = { kind: 'student'; studentId: string } | { kind: 'admin'; studentId: string }

export function LevelHeader({ l, meta }: { l: LevelState; meta: TrackMeta }) {
  return (
    <div className="card relative overflow-hidden p-5 sm:p-7">
      <div className="absolute -top-24 -right-16 h-64 w-64 rounded-full opacity-25 blur-3xl" style={{ background: meta.from }} />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
        <ProgressRing pct={l.pct} size={104} stroke={9} from={meta.from} to={meta.to}>
          <div>
            <div className="text-xl font-extrabold">{Math.round(l.pct * 100)}%</div>
            <div className="text-[10px] font-semibold text-ink-400 uppercase">{l.done}/{l.total} tasks</div>
          </div>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold tracking-wider text-ink-400 uppercase">Level {l.level.number}</span>
            <KindChip kind={l.level.kind} />
            <span className="chip bg-white/5 text-ink-300">⏱ {l.level.duration}</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{l.level.title}</h1>
          <p className="mt-2 text-ink-200">{l.level.goal}</p>
        </div>
      </div>
      <div className="relative mt-5 flex gap-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.08] p-4">
        <Sparkles size={18} className="mt-0.5 shrink-0 text-violet-300" />
        <div>
          <div className="text-xs font-bold tracking-wide text-violet-200 uppercase">How AI changes this level</div>
          <p className="mt-1 text-sm text-ink-200">{l.level.aiAngle}</p>
        </div>
      </div>
    </div>
  )
}

export function TaskList({ l, rows, mode, meta, onLevelChange }: { l: LevelState; rows: Map<string, ProgressRow>; mode: Mode; meta: TrackMeta; onLevelChange?: () => void }) {
  return (
    <div className="mt-6 flex flex-col gap-3">
      {l.tasks.map((t, i) => (
        <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.04, 0.4) }}>
          <TaskCard task={t} levelId={l.level.id} row={rows.get(t.id)} mode={mode} meta={meta} onChange={onLevelChange} />
        </motion.div>
      ))}
    </div>
  )
}

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim())

function StatusChip({ row }: { row?: ProgressRow }) {
  if (!row) return null
  const m = {
    done: { c: 'bg-emerald-400/15 text-emerald-300', t: 'Done', i: Check },
    approved: { c: 'bg-emerald-400/15 text-emerald-300', t: 'Approved', i: ShieldCheck },
    submitted: { c: 'bg-amber-400/15 text-amber-300', t: 'In review', i: Clock },
    changes_requested: { c: 'bg-rose-500/15 text-rose-300', t: 'Needs changes', i: MessageSquareWarning },
  }[row.status]
  return <span className={cx('chip', m.c)}><m.i size={11} /> {m.t}</span>
}

function Proof({ text }: { text: string }) {
  return isUrl(text) ? (
    <a href={text.trim()} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 truncate text-sm font-semibold text-cyan-300 hover:underline">
      <Link2 size={14} className="shrink-0" /> <span className="truncate">{text.trim()}</span>
    </a>
  ) : (
    <p className="text-sm whitespace-pre-wrap text-ink-200">{text}</p>
  )
}

function TaskCard({ task, levelId, row, mode, meta, onChange }: { task: Task; levelId: string; row?: ProgressRow; mode: Mode; meta: TrackMeta; onChange?: () => void }) {
  const save = useSaveTask(mode.studentId)
  const review = useReview()
  const [editing, setEditing] = useState(false)
  const canReview = useCan().can('review')
  const [proof, setProof] = useState(row?.proof ?? '')
  const [fb, setFb] = useState('')
  const [askChanges, setAskChanges] = useState(false)
  const [xpPop, setXpPop] = useState(0)

  const done = row?.status === 'done' || row?.status === 'approved'
  const student = mode.kind === 'student'
  const showForm = student && task.proof !== 'check' && (!row || row.status === 'changes_requested' || editing)

  const pop = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    burst([meta.from, meta.to, '#ffffff'], { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight })
    setXpPop(Date.now())
  }

  const toggleCheck = (e: MouseEvent) => {
    if (!student || row?.status === 'approved') return
    const next = done ? null : 'done'
    if (next) pop(e)
    save.mutate(
      { taskId: task.id, levelId, status: next },
      { onSuccess: () => onChange?.(), onError: (err) => toast.error(errorMessage(err)) },
    )
  }

  const submit = () => {
    const v = proof.trim()
    if (!v) return toast.error(task.proof === 'link' ? 'Paste a link first.' : 'Write your answer first.')
    if (task.proof === 'link' && !isUrl(v)) return toast.error('That does not look like a link. It should start with https://')
    save.mutate(
      { taskId: task.id, levelId, status: 'submitted', proof: v },
      {
        onSuccess: () => {
          setEditing(false)
          toast.success('Submitted! Your trainer will review it.')
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )
  }

  const doReview = (status: 'approved' | 'changes_requested') => {
    if (status === 'changes_requested' && !fb.trim()) return toast.error('Tell the student what to change.')
    review.mutate(
      { studentId: mode.studentId, trackId: meta.id, taskId: task.id, status, feedback: fb },
      {
        onSuccess: () => {
          toast.success(status === 'approved' ? 'Approved ✅' : 'Sent back with feedback')
          setFb('')
          setAskChanges(false)
        },
        onError: (err) => toast.error(errorMessage(err)),
      },
    )
  }

  return (
    <div className={cx('card relative p-4 transition sm:p-5', done && 'border-emerald-400/20 bg-emerald-400/[0.03]', row?.status === 'changes_requested' && 'border-rose-400/30')}>
      <div className="flex gap-3 sm:gap-4">
        {/* Check / status button */}
        <div className="relative pt-0.5">
          <motion.button
            type="button"
            whileTap={student && task.proof === 'check' ? { scale: 0.85 } : undefined}
            onClick={task.proof === 'check' ? toggleCheck : undefined}
            disabled={!student || task.proof !== 'check' || row?.status === 'approved'}
            aria-label={task.proof !== 'check' ? (done ? 'Approved' : 'Needs proof') : done ? 'Mark as not done' : 'Mark as done'}
            className={cx(
              'grid h-8 w-8 place-items-center rounded-xl border-2 transition',
              done ? 'border-transparent text-white' : 'border-white/15 text-transparent',
              student && task.proof === 'check' && !done && 'hover:border-violet-400/70 hover:bg-violet-500/10',
              task.proof !== 'check' && !done && 'border-dashed',
            )}
            style={done ? { background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` } : undefined}
          >
            <AnimatePresence>
              {done && (
                <motion.span initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }}>
                  <Check size={18} strokeWidth={3.2} />
                </motion.span>
              )}
            </AnimatePresence>
          </motion.button>
          <AnimatePresence>
            {xpPop > 0 && (
              <motion.span
                key={xpPop}
                className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 text-xs font-extrabold whitespace-nowrap text-amber-300"
                initial={{ y: 0, opacity: 1 }}
                animate={{ y: -34, opacity: 0 }}
                transition={{ duration: 1.1 }}
                onAnimationComplete={() => setXpPop(0)}
              >
                +{task.xp} XP
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={cx('font-bold', done && 'text-ink-200')}>{task.title}</h3>
            <span className="chip bg-amber-400/10 text-amber-300">+{task.xp} XP</span>
            {task.proof !== 'check' && (
              <span className="chip bg-white/5 text-ink-300">{task.proof === 'link' ? <><Link2 size={11} /> Link proof</> : <><PenLine size={11} /> Written proof</>}</span>
            )}
            <StatusChip row={row} />
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-300">{task.description}</p>

          {task.resources.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {task.resources.map((r) => (
                <a key={r.url} href={r.url} target="_blank" rel="noopener noreferrer" className="chip bg-white/[0.05] py-1 text-ink-200 transition hover:bg-white/10">
                  <ExternalLink size={11} /> {r.label}
                </a>
              ))}
            </div>
          )}

          {row?.feedback && (
            <div className={cx('mt-3 rounded-xl border p-3 text-sm', row.status === 'changes_requested' ? 'border-rose-400/30 bg-rose-500/10 text-rose-100' : 'border-emerald-400/20 bg-emerald-400/5 text-emerald-100')}>
              <div className="mb-1 text-[11px] font-bold tracking-wide uppercase opacity-80">Trainer feedback</div>
              {row.feedback}
            </div>
          )}

          {row?.proof && !showForm && (
            <div className="mt-3 rounded-xl border border-white/[0.06] bg-ink-900/60 p-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-bold tracking-wide text-ink-400 uppercase">
                Submitted proof
                {student && row.status === 'submitted' && (
                  <button className="font-semibold text-violet-300 normal-case hover:underline" onClick={() => { setProof(row.proof ?? ''); setEditing(true) }}>Edit</button>
                )}
              </div>
              <Proof text={row.proof} />
            </div>
          )}

          {showForm && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-3 overflow-hidden">
              {task.proof === 'link' ? (
                <input className="input" value={proof} onChange={(e) => setProof(e.target.value)} placeholder={task.hint ?? 'https://'} inputMode="url" onKeyDown={(e) => e.key === 'Enter' && submit()} />
              ) : (
                <textarea className="input min-h-28" value={proof} onChange={(e) => setProof(e.target.value)} placeholder={task.hint ?? 'Write your answer'} maxLength={4000} />
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button className="btn-primary" onClick={submit} disabled={save.isPending}>
                  {save.isPending ? <Spinner /> : <Send size={15} />} {row?.status === 'changes_requested' ? 'Resubmit' : editing ? 'Update' : 'Submit for review'}
                </button>
                {editing && <button className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
                {task.hint && <span className="text-xs text-ink-400">{task.hint}</span>}
              </div>
            </motion.div>
          )}

          {student && row?.status === 'done' && task.proof === 'check' && (
            <button onClick={toggleCheck} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-ink-400 hover:text-ink-200"><Undo2 size={12} /> Undo</button>
          )}

          {/* Admin review controls */}
          {mode.kind === 'admin' && canReview && (row?.status === 'submitted' || row?.status === 'approved' || row?.status === 'changes_requested') && (
            <div className="mt-3 flex flex-col gap-2">
              {(askChanges || row.status !== 'approved') && (
                <textarea className="input min-h-16" placeholder="Feedback for the student (required when requesting changes)" value={fb} onChange={(e) => setFb(e.target.value)} maxLength={2000} />
              )}
              <div className="flex flex-wrap gap-2">
                {row.status !== 'approved' && (
                  <button className="btn bg-emerald-500/90 text-white hover:bg-emerald-500" onClick={() => doReview('approved')} disabled={review.isPending}>
                    <ShieldCheck size={15} /> Approve
                  </button>
                )}
                {row.status !== 'changes_requested' && (
                  <button className="btn-danger" onClick={() => (row.status === 'approved' && !askChanges ? setAskChanges(true) : doReview('changes_requested'))} disabled={review.isPending}>
                    <XCircle size={15} /> {row.status === 'approved' && !askChanges ? 'Reopen' : 'Request changes'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
