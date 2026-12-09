import { motion } from 'motion/react'
import { Send } from 'lucide-react'
import type { Task } from '../../content'
import { Spinner } from '../ui'

/** Student's link / written answer box with Submit (or Resubmit / Update). */
export function ProofForm({ task, proof, setProof, submit, pending, label, onCancel }: {
  task: Task; proof: string; setProof: (v: string) => void; submit: () => void; pending: boolean; label: string; onCancel?: () => void
}) {
  return (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-3 overflow-hidden">
              {task.proof === 'link' ? (
                <input className="input" value={proof} onChange={(e) => setProof(e.target.value)} placeholder={task.hint ?? 'https://'} inputMode="url" onKeyDown={(e) => e.key === 'Enter' && submit()} />
              ) : (
                <textarea className="input min-h-28" value={proof} onChange={(e) => setProof(e.target.value)} placeholder={task.hint ?? 'Write your answer'} maxLength={4000} />
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button className="btn-primary" onClick={submit} disabled={pending}>
                  {pending ? <Spinner /> : <Send size={15} />} {label}
                </button>
                {onCancel && <button className="btn-ghost" onClick={onCancel}>Cancel</button>}
                {task.hint && <span className="text-xs text-ink-400">{task.hint}</span>}
              </div>
            </motion.div>
  )
}
