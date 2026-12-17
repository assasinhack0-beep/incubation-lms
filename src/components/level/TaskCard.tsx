import { useState, type MouseEvent } from 'react'
import { toast } from 'sonner'
import { Bot, ExternalLink, Link2, MapPin, PenLine, Undo2 } from 'lucide-react'
import type { Task, TrackMeta } from '../../content'
import type { ProgressRow } from '../../lib/types'
import { useSaveTask } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import { useCan } from '../../lib/perms'
import { cx } from '../ui'
import { burst } from '../celebrate'
import { Proof, StatusChip } from './bits'
import { CheckButton } from './CheckButton'
import { ProofForm } from './ProofForm'
import { ReviewControls } from './ReviewControls'
import { isUrl, type Mode } from './types'
import { isAiFeedback, plain } from '../../lib/plain'

export function TaskCard({ task, levelId, row, mode, meta, onChange }: { task: Task; levelId: string; row?: ProgressRow; mode: Mode; meta: TrackMeta; onChange?: () => void }) {
  const save = useSaveTask(mode.studentId)
  const [editing, setEditing] = useState(false)
  const canReview = useCan().can('review')
  const [proof, setProof] = useState(row?.proof ?? '')
  const [note, setNote] = useState(row?.proof_note ?? '')
  const [proofErr, setProofErr] = useState('')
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
    const problem = !v ? (task.proof === 'link' ? 'Paste a link first.' : 'Write your answer first.')
      : task.proof === 'link' && !isUrl(v) ? 'That does not look like a link. It should start with https://' : ''
    setProofErr(problem)
    if (problem) return
    save.mutate(
      { taskId: task.id, levelId, status: 'submitted', proof: v, ...(task.proof === 'link' ? { note } : {}) },
      {
        onSuccess: () => {
          setEditing(false)
          toast.success('Submitted! Your trainer will review it.')
        },
        onError: (err) => setProofErr(errorMessage(err)), // the answer stays in the box
      },
    )
  }

  return (
    <div className={cx('card relative p-4 transition sm:p-5', done && 'border-emerald-400/20 bg-emerald-400/[0.03]', row?.status === 'changes_requested' && 'border-rose-400/30')}>
      <div className="flex gap-3 sm:gap-4">
        {/* Check / status button */}
        <CheckButton task={task} row={row} meta={meta} done={done} student={student} onToggle={toggleCheck} xpPop={xpPop} clearPop={() => setXpPop(0)} />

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

          {row?.source === 'placement' && (
            <p className="mt-3 flex items-center gap-1 text-xs text-sky-300"><MapPin size={12} /> Marked complete when your trainer set your level.</p>
          )}

          {row?.feedback && (
            <div className={cx('mt-3 rounded-xl border p-3 text-sm', row.status === 'changes_requested' ? 'border-rose-400/30 bg-rose-500/10 text-rose-100' : 'border-emerald-400/20 bg-emerald-400/5 text-emerald-100')}>
              <div className="mb-1 text-[11px] font-bold tracking-wide uppercase opacity-80">{isAiFeedback(row.feedback) ? <span className="inline-flex items-center gap-1"><Bot size={12} /> AI reviewer feedback</span> : 'Trainer feedback'}</div>
              {plain(row.feedback)}
            </div>
          )}

          {row?.proof && !showForm && (
            <div className="mt-3 rounded-xl border border-white/[0.06] bg-ink-900/60 p-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-bold tracking-wide text-ink-400 uppercase">
                Submitted proof
                {student && row.status === 'submitted' && (
                  <button className="font-semibold text-violet-300 normal-case hover:underline" onClick={() => { setProof(row.proof ?? ''); setNote(row.proof_note ?? ''); setEditing(true) }}>Edit</button>
                )}
              </div>
              <Proof text={row.proof} />
              {row.proof_note && <p className="mt-2 text-sm text-ink-300" data-testid="proof-note"><span className="font-semibold text-ink-400">What I built: </span>{row.proof_note}</p>}
            </div>
          )}

          {showForm && (
            <ProofForm
              task={task} proof={proof} setProof={(v) => { setProof(v); if (proofErr) setProofErr('') }} note={note} setNote={setNote} submit={submit} pending={save.isPending} error={proofErr}
              label={row?.status === 'changes_requested' ? 'Resubmit' : editing ? 'Update' : 'Submit for review'}
              onCancel={editing ? () => setEditing(false) : undefined}
            />
          )}

          {student && row?.status === 'done' && task.proof === 'check' && (
            <button onClick={toggleCheck} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-ink-400 hover:text-ink-200"><Undo2 size={12} /> Undo</button>
          )}

          {/* Admin review controls */}
          {mode.kind === 'admin' && canReview && row && row.status !== 'done' && <ReviewControls row={row} studentId={mode.studentId} taskId={task.id} meta={meta} />}
        </div>
      </div>
    </div>
  )
}
