import { useState } from 'react'
import { toast } from 'sonner'
import { ShieldCheck, XCircle } from 'lucide-react'
import type { TrackMeta } from '../../content'
import { useReview } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import type { ProgressRow } from '../../lib/types'

/** Trainer: approve, request changes, or reopen an approved task. */
export function ReviewControls({ row, studentId, taskId, meta }: { row: ProgressRow; studentId: string; taskId: string; meta: TrackMeta }) {
  const review = useReview()
  const [fb, setFb] = useState('')
  const [askChanges, setAskChanges] = useState(false)

  const doReview = (status: 'approved' | 'changes_requested') => {
    if (status === 'changes_requested' && !fb.trim()) return toast.error('Tell the student what to change.')
    review.mutate(
      { studentId, trackId: meta.id, taskId, status, feedback: fb },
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
  )
}
