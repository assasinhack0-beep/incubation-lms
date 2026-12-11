import { useMemo, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { toast } from 'sonner'
import { Eye, Megaphone, Trash2 } from 'lucide-react'
import { useAnnouncementReadCounts, useAnnouncements, useDeleteAnnouncement, useOverview } from '../../../lib/queries'
import { audienceText } from '../../../lib/announce'
import { timeAgo } from '../../../lib/progress'
import { useAuth } from '../../../auth/AuthProvider'
import { useCan } from '../../../lib/perms'
import { errorMessage } from '../../../lib/supabase'
import type { Announcement, Batch } from '../../../lib/types'
import { Empty, Modal, PageLoader } from '../../../components/ui'
import { Busy } from '../../../components/Busy'

/** Sent announcements, newest first, with "Read by X of Y" (one request for the whole page). */
export function SentList() {
  const list = useAnnouncements()
  const overview = useOverview()
  const del = useDeleteAnnouncement()
  const { profile: me } = useAuth()
  const { isSuper, batches } = useCan()
  const [confirm, setConfirm] = useState<Announcement | null>(null)
  const rows = useMemo(() => list.data ?? [], [list.data])
  const ids = useMemo(() => rows.map((a) => a.id), [rows])
  const counts = useAnnouncementReadCounts(ids).data
  const names = new Map((overview.data ?? []).map((p) => [p.id, p]))

  // Mirrors public._ann_can_manage (the database decides; this only hides the button).
  const canDelete = (a: Announcement) =>
    isSuper || a.created_by === me?.id ||
    ((a.audience === 'all' || a.audience === 'track') && batches.length > 1) ||
    (a.audience === 'batch' && batches.includes(a.audience_value as Batch)) ||
    (a.audience === 'person' && names.get(a.audience_value ?? '')?.role === 'student')

  if (list.isLoading) return <PageLoader />
  if (!rows.length) return <Empty icon={<Megaphone />} title="No announcements yet" />
  return (
    <div className="flex flex-col gap-3">
      <AnimatePresence initial={false}>
        {rows.map((a) => {
          const c = counts?.get(a.id)
          return (
            <m.div key={a.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, height: 0 }} className="card p-4" data-testid="sent-item">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{a.title}</div>
                  {a.body && <p className="mt-1 text-sm whitespace-pre-wrap text-ink-200">{a.body}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-400">
                    <span className="chip bg-white/5 text-ink-300">{audienceText(a)}</span>
                    {c && <span className="inline-flex items-center gap-1" data-testid="read-by"><Eye size={12} /> Read by {c.reads} of {c.reach}</span>}
                    <span>{timeAgo(a.created_at)}</span>
                    {a.created_by && names.get(a.created_by) && <span>by {names.get(a.created_by)!.full_name}</span>}
                  </div>
                </div>
                {canDelete(a) && (
                  <button className="rounded-lg p-2 text-ink-400 hover:bg-rose-500/10 hover:text-rose-300" onClick={() => setConfirm(a)} aria-label="Delete announcement"><Trash2 size={16} /></button>
                )}
              </div>
            </m.div>
          )
        })}
      </AnimatePresence>
      {list.hasNextPage && (
        <button className="btn-ghost mx-auto" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}><Busy busy={list.isFetchingNextPage} text="Loading…">Load older</Busy></button>
      )}
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Delete announcement?">
        <p className="text-sm text-ink-300">It disappears for everyone it was sent to. Notifications already delivered stay on their phones.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="btn-danger" onClick={() => confirm && del.mutate(confirm.id, { onSuccess: () => { setConfirm(null); toast.success('Deleted') }, onError: (e) => toast.error(errorMessage(e)) })}>
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </Modal>
    </div>
  )
}
