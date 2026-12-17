import { m } from 'motion/react'
import { Info, Send } from 'lucide-react'
import type { Task } from '../../content'
import { linkHint } from '../../lib/linkHints'
import { FieldError } from '../ui'
import { Busy } from '../Busy'

/** Student's link / written answer box with Submit (or Resubmit / Update). Link tasks also get an optional
 *  "What did you build?" note (given to the AI reviewer and to trainers) and a tip for links that need sharing. */
export function ProofForm({ task, proof, setProof, note, setNote, submit, pending, label, onCancel, error }: {
  task: Task; proof: string; setProof: (v: string) => void; note: string; setNote: (v: string) => void
  submit: () => void; pending: boolean; label: string; onCancel?: () => void; error?: string
}) {
  const id = `proof-${task.id}`
  const a11y = { id, 'aria-label': task.proof === 'link' ? 'Link to your work' : 'Your answer', 'aria-invalid': !!error, 'aria-describedby': `${id}-err` }
  const tip = task.proof === 'link' ? linkHint(proof) : null
  return (
            <m.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-3 overflow-hidden">
              {task.proof === 'link' ? (
                <input {...a11y} className="input" value={proof} onChange={(e) => setProof(e.target.value)} placeholder={task.hint ?? 'https://'} inputMode="url" onKeyDown={(e) => e.key === 'Enter' && submit()} />
              ) : (
                <textarea {...a11y} className="input min-h-28" value={proof} onChange={(e) => setProof(e.target.value)} placeholder={task.hint ?? 'Write your answer'} maxLength={4000} />
              )}
              <FieldError id={`${id}-err`} text={error} />
              {tip && <p className="mt-1.5 flex gap-1.5 text-xs text-sky-200" data-testid="link-hint"><Info size={13} className="mt-0.5 shrink-0" />{tip}</p>}
              {task.proof === 'link' && (
                <>
                  <label className="label mt-3" htmlFor={`${id}-note`}>What did you build? <span className="font-normal text-ink-400">(optional, 2–3 lines, helps the review)</span></label>
                  <textarea id={`${id}-note`} className="input min-h-16" rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. A landing page for a bakery with a menu, prices and a contact form." />
                </>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button className="btn-primary" onClick={submit} disabled={pending}>
                  <Busy busy={pending} text="Sending…" icon={<Send size={15} />}>{label}</Busy>
                </button>
                {onCancel && <button className="btn-ghost" onClick={onCancel}>Cancel</button>}
                {task.hint && <span className="text-xs text-ink-400">{task.hint}</span>}
              </div>
            </m.div>
  )
}
