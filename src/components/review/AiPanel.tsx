import { useState } from 'react'
import { toast } from 'sonner'
import { Bot, ChevronDown, Loader2, RotateCw, ShieldCheck, XCircle } from 'lucide-react'
import { useAiRequest } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import type { AiReview } from '../../lib/types'
import { cx } from '../ui'

/** AI status / suggestion for one submission in the review queue. The trainer always has the final say. */
export function AiPanel({ ai, studentId, taskId, canAsk, busy, onUse }: {
  ai?: AiReview; studentId: string; taskId: string; canAsk: boolean; busy: boolean
  onUse: (status: 'approved' | 'changes_requested', feedback: string) => void
}) {
  const ask = useAiRequest()
  const [why, setWhy] = useState(false)
  const askBtn = (label: string) => (
    <button className="btn-ghost py-1.5 text-xs" disabled={ask.isPending}
      onClick={() => ask.mutate({ studentId, taskId }, { onError: (e) => toast.error(errorMessage(e)) })}>
      {ask.isPending ? <Loader2 size={13} className="animate-spin" /> : <RotateCw size={13} />} {label}
    </button>
  )

  if (!ai) return canAsk ? <div className="mt-3">{askBtn('Ask AI for a suggestion')}</div> : null
  if (ai.status === 'queued' || ai.status === 'running') {
    return <div className="mt-3 flex items-center gap-2 text-sm text-violet-200"><Loader2 size={15} className="animate-spin" /> AI is reviewing{ai.error ? ' (waiting: Groq is busy)' : '…'}</div>
  }
  if (ai.status === 'failed') {
    return <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-400"><Bot size={15} /> AI could not review this: {ai.error} {canAsk && askBtn('Try again')}</div>
  }
  if (ai.status !== 'done' || !ai.decision) return null
  const approve = ai.decision === 'approve'
  return (
    <div className="mt-3 rounded-xl border border-violet-400/25 bg-violet-500/[0.07] p-3" data-testid="ai-suggestion">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="flex items-center gap-1 font-bold text-violet-200"><Bot size={14} /> AI suggests</span>
        <span className={cx('chip', approve ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300')}>{approve ? 'Approve' : 'Request changes'}</span>
        <span className="text-ink-400">{Math.round((ai.confidence ?? 0) * 100)}% sure</span>
        {ai.flags.map((f) => <span key={f} className="chip bg-amber-400/10 text-amber-200">{f}</span>)}
      </div>
      <p className="mt-2 text-sm text-ink-200">{ai.feedback}</p>
      {ai.reasoning && (
        <button className="mt-1 flex items-center gap-1 text-xs text-ink-400 hover:text-white" onClick={() => setWhy(!why)}>
          <ChevronDown size={13} className={cx('transition', why && 'rotate-180')} /> Why
        </button>
      )}
      {why && <p className="mt-1 text-xs text-ink-400">{ai.reasoning}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={cx('btn py-1.5 text-sm', approve ? 'bg-emerald-500/90 text-white hover:bg-emerald-500' : 'btn-danger')} disabled={busy}
          onClick={() => onUse(approve ? 'approved' : 'changes_requested', ai.feedback ?? '')}>
          {approve ? <ShieldCheck size={14} /> : <XCircle size={14} />} {approve ? 'Approve' : 'Request changes'} with this feedback
        </button>
      </div>
    </div>
  )
}
