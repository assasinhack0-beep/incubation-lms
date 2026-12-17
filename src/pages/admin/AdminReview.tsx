import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, m } from 'motion/react'
import { toast } from 'sonner'
import { CheckCircle2, Link2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { useAiChecks, useAiEnabled, useAiReviews, useCatalogSync, useReview, useReviewQueue } from '../../lib/queries'
import { AiChecks } from './review/AiChecks'
import { useTracks } from '../../lib/useTracks'
import { errorMessage } from '../../lib/supabase'
import { timeAgo } from '../../lib/progress'
import { TRACK_BY_ID, type Task, type Level } from '../../content'
import type { AiReview, QueueRow } from '../../lib/types'
import { AiPanel } from '../../components/review/AiPanel'
import { useCan } from '../../lib/perms'
import { PageHeader } from '../../components/Layout'
import { Avatar, Empty, PageLoader, TrackBadge, cx } from '../../components/ui'
import { useBatchFilter } from '../../components/BatchFilter'
import { useTitle } from '../../lib/useTitle'
import { throwIfFailed } from '../../lib/errors'
import { plain } from '../../lib/plain'
import { Busy } from '../../components/Busy'

export default function AdminReview() {
  useTitle('Review queue')
  const q = useReviewQueue()
  throwIfFailed(q.error, !!q.data)
  const rows = useMemo(() => q.data ?? [], [q.data])
  const { tracks, loading } = useTracks(rows.map((r) => r.profiles?.track_id))
  const { batch, node: batchFilter } = useBatchFilter()
  const aiOn = useAiEnabled()
  const ai = useAiReviews(aiOn)
  useCatalogSync()
  const { can } = useCan()
  const checksOn = aiOn && can('review')
  const checks = useAiChecks(checksOn)
  const [params, setParams] = useSearchParams()
  const view = checksOn && params.get('view') === 'checks' ? 'checks' : 'queue'
  const nChecks = (checks.data ?? []).filter((r) => batch === 'all' || r.batch === batch).length
  const aiBy = useMemo(() => new Map((ai.data ?? []).map((x) => [`${x.student_id}:${x.task_id}`, x])), [ai.data])

  const lookup = useMemo(() => {
    const m = new Map<string, { task: Task; level: Level }>()
    tracks.forEach((t) => t.levels.forEach((level) => level.tasks.forEach((task) => m.set(task.id, { task, level }))))
    return m
  }, [tracks])

  if (q.isLoading || loading) return <PageLoader />
  const shown = rows.filter((r) => batch === 'all' || r.profiles?.batch === batch)

  return (
    <div>
      <PageHeader title="Review queue" subtitle="Oldest first. Approving a task counts it toward the student's level unlock.">
        <div className="flex gap-2">
          {batchFilter}
          <button className="btn-ghost" onClick={() => q.refetch()} disabled={q.isFetching} aria-label="Refresh"><RefreshCw size={16} className={cx(q.isFetching && 'animate-spin')} /></button>
        </div>
      </PageHeader>
      {checksOn && (
        <div className="mb-4 flex gap-1 rounded-xl border border-white/[0.08] p-1 sm:w-fit" role="tablist" aria-label="Review">
          {(['queue', 'checks'] as const).map((v) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setParams(v === 'checks' ? { view: 'checks' } : {}, { replace: true })}
              className={cx('flex-1 rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap sm:flex-none', view === v ? 'bg-primary text-paper' : 'text-ink-300 hover:bg-white/5')}>
              {v === 'queue' ? 'Waiting' : <><span className="sm:hidden">AI checks</span><span className="hidden sm:inline">Check AI decisions</span></>}
              {v === 'checks' && nChecks > 0 && <span className="ml-2 rounded-full bg-amber-400 px-1.5 text-xs text-ink-900" aria-label={`${nChecks} to check`}>{nChecks}</span>}
            </button>
          ))}
        </div>
      )}
      {view === 'checks' ? <AiChecks batch={batch} /> : shown.length === 0 ? (
        <Empty icon={<CheckCircle2 size={24} />} title="All caught up!" text="No submissions waiting for review." />
      ) : (
        <div className="flex flex-col gap-3">
          <AnimatePresence initial={false}>
            {shown.map((r) => (
              <QueueItem key={`${r.student_id}:${r.task_id}`} r={r} info={lookup.get(r.task_id)} aiOn={aiOn}
                ai={((x) => (x && x.proof === r.proof ? x : undefined))(aiBy.get(`${r.student_id}:${r.task_id}`))} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}

function QueueItem({ r, info, ai, aiOn }: { r: QueueRow; info?: { task: Task; level: Level }; ai?: AiReview; aiOn: boolean }) {
  const review = useReview()
  const { can } = useCan()
  const [fb, setFb] = useState('')
  const [showFb, setShowFb] = useState(false)
  const meta = r.profiles?.track_id ? TRACK_BY_ID[r.profiles.track_id] : null
  const isUrl = /^https?:\/\/\S+$/i.test((r.proof ?? '').trim())

  const go = (status: 'approved' | 'changes_requested', feedback = fb) => {
    if (status === 'changes_requested' && !feedback.trim()) { setShowFb(true); return toast.error('Write what the student should change.') }
    review.mutate({ studentId: r.student_id, trackId: r.profiles?.track_id, taskId: r.task_id, status, feedback }, {
      onSuccess: () => toast.success(status === 'approved' ? `Approved for ${r.profiles?.full_name}` : 'Sent back with feedback'),
      onError: (e) => toast.error(errorMessage(e)),
    })
  }

  return (
    <m.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, height: 0, marginTop: 0 }} className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={r.profiles?.full_name ?? '?'} size={36} from={meta?.from} to={meta?.to} id={r.student_id} v={r.profiles?.avatar_version} />
        <div className="min-w-0 flex-1">
          <Link to={`/admin/students/${r.student_id}`} className="font-bold hover:underline">{r.profiles?.full_name}</Link>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
            <TrackBadge id={r.profiles?.track_id} />
            {r.profiles?.batch && <span className="capitalize">{r.profiles.batch}</span>}
            <span>· {timeAgo(r.updated_at)}</span>
          </div>
        </div>
      </div>
      <div className="mt-3">
        <div className="text-xs font-semibold text-ink-400">Level {info?.level.number}: {info?.level.title}</div>
        <div className="font-bold">{info?.task.title ?? r.task_id}</div>
        {info && <p className="mt-1 line-clamp-2 text-sm text-ink-300">{info.task.description}</p>}
      </div>
      <div className="mt-3 rounded-xl border border-white/[0.06] bg-ink-900/60 p-3">
        {isUrl ? (
          <a href={r.proof!.trim()} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 truncate text-sm font-semibold text-cyan-300 hover:underline"><Link2 size={14} className="shrink-0" /><span className="truncate">{r.proof}</span></a>
        ) : <p className="text-sm whitespace-pre-wrap text-ink-200">{r.proof}</p>}
        {r.proof_note && <p className="mt-2 text-sm text-ink-300" data-testid="proof-note"><span className="font-semibold text-ink-400">What I built: </span>{r.proof_note}</p>}
      </div>
      {r.feedback && <p className="mt-2 text-xs text-ink-400">Previous feedback: {plain(r.feedback)}</p>}
      <AiPanel ai={ai} studentId={r.student_id} taskId={r.task_id} busy={review.isPending} onUse={(st, f) => go(st, f)}
        canAsk={aiOn && can('review') && (info?.task.proof === 'link' || info?.task.proof === 'text')} />
      <AnimatePresence>
        {showFb && (
          <m.textarea initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 80 }} exit={{ opacity: 0, height: 0 }} className="input mt-3" placeholder="Feedback (optional when approving, required when requesting changes)" value={fb} onChange={(e) => setFb(e.target.value)} maxLength={2000} />
        )}
      </AnimatePresence>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn bg-emerald-500 text-paper hover:bg-emerald-600" onClick={() => go('approved')} disabled={review.isPending}><Busy busy={review.isPending} text="Saving…" icon={<ShieldCheck size={15} />}>Approve</Busy></button>
        <button className="btn-danger" onClick={() => go('changes_requested')} disabled={review.isPending}><XCircle size={15} /> Request changes</button>
        {!showFb && <button className="btn-ghost" onClick={() => setShowFb(true)}>Add feedback</button>}
      </div>
    </m.div>
  )
}
