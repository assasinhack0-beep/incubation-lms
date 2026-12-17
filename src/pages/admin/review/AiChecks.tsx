import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Bot, CheckCircle2, ChevronDown, Link2, ShieldCheck, ThumbsUp, XCircle } from 'lucide-react'
import { useAiChecks, useAiMarkChecked, useReview, type AiCheck } from '../../../lib/queries'
import { errorMessage } from '../../../lib/supabase'
import { timeAgo } from '../../../lib/progress'
import { TRACK_BY_ID } from '../../../content'
import { Avatar, Empty, PageLoader, TrackBadge, cx } from '../../../components/ui'
import { Busy } from '../../../components/Busy'
import { batchLabel } from '../../../lib/perms'
import type { Batch } from '../../../lib/types'

/** Item 24: AI decisions applied on their own that deserve a look. Keep them, or override like any review. */
const NOT_CHECKED = 'not AI-checked'

export function AiChecks({ batch }: { batch: string }) {
  const q = useAiChecks(true)
  const [only, setOnly] = useState<'all' | 'unchecked'>('all')
  if (q.isLoading) return <PageLoader />
  const inBatch = (q.data ?? []).filter((r) => batch === 'all' || r.batch === batch)
  const unchecked = inBatch.filter((r) => r.flags.includes(NOT_CHECKED)).length
  const rows = inBatch.filter((r) => only === 'all' || r.flags.includes(NOT_CHECKED))
  if (!inBatch.length) return <Empty icon={<CheckCircle2 size={24} />} title="Nothing to check" text="AI decisions with low confidence, an unreachable page, suspicious text, or work the AI could not read show up here." />
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-400">These were decided by the AI on its own. Keep the decision, or change it: the student is told either way.</p>
      <div className="flex flex-wrap gap-1 rounded-xl bg-white/[0.04] p-1 self-start" role="tablist" aria-label="Show">
        {([['all', `All (${inBatch.length})`], ['unchecked', `Not AI-checked (${unchecked})`]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={only === k} onClick={() => setOnly(k)} data-testid={`ai-filter-${k}`}
            className={cx('rounded-lg px-3 py-1.5 text-sm font-semibold transition', only === k ? 'bg-white/10 text-white' : 'text-ink-300 hover:text-white')}>{l}</button>
        ))}
      </div>
      {only === 'unchecked' && <p className="text-xs text-ink-400">The link opened but the AI could not read it fully (JavaScript-only site, a file, too large, or it asked for something students cannot send), so it was approved. Open it and spot-check.</p>}
      {rows.length ? rows.map((r) => <CheckItem key={r.id} r={r} />) : <p className="text-sm text-ink-400">Nothing here.</p>}
    </div>
  )
}

function CheckItem({ r }: { r: AiCheck }) {
  const review = useReview()
  const mark = useAiMarkChecked()
  const qc = useQueryClient()
  const [fb, setFb] = useState('')
  const [why, setWhy] = useState(false)
  const meta = r.track_id ? TRACK_BY_ID[r.track_id as keyof typeof TRACK_BY_ID] : null
  const approved = r.decision === 'approve'
  const isUrl = /^https?:\/\/\S+$/i.test((r.proof ?? '').trim())
  const busy = review.isPending || mark.isPending

  const override = () => {
    const status = approved ? 'changes_requested' : 'approved'
    if (status === 'changes_requested' && !fb.trim()) return toast.error('Write what the student should change.')
    review.mutate({ studentId: r.student_id, trackId: r.track_id as never, taskId: r.task_id, status, feedback: fb }, {
      onSuccess: () => { qc.invalidateQueries({ queryKey: ['ai', 'checks'] }); toast.success(status === 'approved' ? `Approved for ${r.full_name}` : 'Sent back with your feedback') },
      onError: (e) => toast.error(errorMessage(e)),
    })
  }
  const keep = () => mark.mutate(r.id, { onSuccess: () => toast.success('Kept the AI decision'), onError: (e) => toast.error(errorMessage(e)) })

  return (
    <div className="card p-4 sm:p-5" data-testid="ai-check">
      <div className="flex items-center gap-3">
        <Avatar name={r.full_name} size={36} from={meta?.from} id={r.student_id} v={r.avatar_version} />
        <div className="min-w-0 flex-1">
          <Link to={`/admin/students/${r.student_id}`} className="block truncate font-bold hover:underline">{r.full_name}</Link>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-400" data-testid="chip-row">
            <TrackBadge id={r.track_id as never} />
            {r.batch && <span className="chip bg-white/5 text-ink-300">{batchLabel(r.batch as Batch)}</span>}
            <span className="whitespace-nowrap">{timeAgo(r.decided_at)}</span>
          </div>
        </div>
      </div>
      <div className="mt-3">
        {r.level_title && <div className="text-xs font-semibold text-ink-400">{r.level_title}</div>}
        <div className="font-bold">{r.task_title ?? r.task_id}</div>
      </div>
      {r.proof && (
        <div className="mt-2 rounded-xl border border-white/[0.06] bg-ink-900/60 p-3">
          {isUrl
            ? <a href={r.proof.trim()} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-cyan-300 hover:underline"><Link2 size={14} className="shrink-0" /><span className="truncate">{r.proof}</span></a>
            : <p className="line-clamp-4 text-sm whitespace-pre-wrap text-ink-200">{r.proof}</p>}
          {r.proof_note && <p className="mt-2 text-sm text-ink-300" data-testid="proof-note"><span className="font-semibold text-ink-400">What I built: </span>{r.proof_note}</p>}
        </div>
      )}
      <div className="mt-3 rounded-xl border border-violet-400/25 bg-violet-500/[0.07] p-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="flex items-center gap-1 font-bold text-violet-200"><Bot size={14} /> AI decided</span>
          <span className={cx('chip', approved ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300')}>{approved ? 'Approved' : 'Changes requested'}</span>
          <span className="whitespace-nowrap text-ink-400">{Math.round((r.confidence ?? 0) * 100)}% sure</span>
          {r.flags.map((f) => <span key={f} className={cx('chip', f === NOT_CHECKED ? 'bg-sky-500/15 text-sky-200' : 'bg-amber-400/10 text-amber-200')} data-testid={f === NOT_CHECKED ? 'not-checked-chip' : undefined}>{f === NOT_CHECKED ? 'Not AI-checked' : f}</span>)}
        </div>
        {r.feedback && <p className="mt-2 text-sm text-ink-200">{r.feedback}</p>}
        {r.reasoning && (
          <button className="mt-1 flex items-center gap-1 text-xs text-ink-400 hover:text-white" onClick={() => setWhy(!why)}>
            <ChevronDown size={13} className={cx('transition', why && 'rotate-180')} /> Why
          </button>
        )}
        {why && <p className="mt-1 text-xs text-ink-400">{r.reasoning}</p>}
      </div>
      <textarea className="input mt-3" rows={2} maxLength={2000} value={fb} onChange={(e) => setFb(e.target.value)}
        placeholder={approved ? 'Feedback if you send it back (required)' : 'Feedback if you approve (optional)'} aria-label="Your feedback" />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={keep} disabled={busy}><Busy busy={mark.isPending} text="Saving…" icon={<ThumbsUp size={15} />}>Keep AI decision</Busy></button>
        <button className={cx('btn', approved ? 'btn-danger' : 'bg-emerald-500 text-paper hover:bg-emerald-600')} onClick={override} disabled={busy}>
          <Busy busy={review.isPending} text="Saving…" icon={approved ? <XCircle size={15} /> : <ShieldCheck size={15} />}>{approved ? 'Request changes instead' : 'Approve instead'}</Busy>
        </button>
      </div>
    </div>
  )
}
