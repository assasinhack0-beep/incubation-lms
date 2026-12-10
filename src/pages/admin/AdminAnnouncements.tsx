import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { toast } from 'sonner'
import { Megaphone, Send, Trash2 } from 'lucide-react'
import { useAnnouncements, useCreateAnnouncement, useDeleteAnnouncement, useOverview } from '../../lib/queries'
import { timeAgo } from '../../lib/progress'
import { TRACKS, TRACK_BY_ID, type TrackId } from '../../content'
import type { Announcement, Batch } from '../../lib/types'
import { PageHeader } from '../../components/Layout'
import { Empty, Modal, PageLoader, Spinner } from '../../components/ui'
import { errorMessage } from '../../lib/supabase'
import { batchLabel, useCan } from '../../lib/perms'
import { useTitle } from '../../lib/useTitle'

export function audienceText(a: Pick<Announcement, 'audience' | 'audience_value'>) {
  if (a.audience === 'all') return 'All students'
  if (a.audience === 'batch') return `${a.audience_value === 'boys' ? 'Boys' : 'Girls'} batch`
  const t = TRACK_BY_ID[a.audience_value as TrackId]
  return t ? t.title : 'One field'
}

export default function AdminAnnouncements() {
  useTitle('Announcements')
  const list = useAnnouncements()
  const overview = useOverview()
  const create = useCreateAnnouncement()
  const del = useDeleteAnnouncement()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const { batches } = useCan()
  // A trainer looking after one batch can only post to that batch (the database enforces it too).
  const full = batches.length > 1
  const [target, setTarget] = useState(full ? 'all' : `batch:${batches[0]}`)
  const [confirm, setConfirm] = useState<Announcement | null>(null)

  const names = new Map((overview.data ?? []).map((p) => [p.id, p.full_name]))
  const [audience, value] = target === 'all' ? ['all', null] : (target.split(':') as ['batch' | 'track', string])
  const reach = (overview.data ?? []).filter(
    (p) => p.role === 'student' && p.is_active && (audience === 'all' || (audience === 'batch' ? p.batch === value : p.track_id === value)),
  ).length

  const send = () => {
    if (!title.trim()) return toast.error('Write a title.')
    create.mutate(
      { title: title.trim(), body: body.trim(), audience: audience as Announcement['audience'], audience_value: value },
      {
        onSuccess: () => { toast.success(`Sent to ${reach} student${reach === 1 ? '' : 's'}`); setTitle(''); setBody('') },
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title="Announcements" subtitle="Shows on students’ home screen and is sent as a notification to those who turned them on." />

      <div className="card p-5">
        <label className="label" htmlFor="ann-title">Title</label>
        <input id="ann-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. No class on Friday" />
        <label className="label mt-4" htmlFor="ann-body">Message</label>
        <textarea id="ann-body" className="input min-h-28" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Details (optional)" />
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <label className="label" htmlFor="ann-to">Send to</label>
            <select id="ann-to" className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
              {full && <option value="all">All students</option>}
              {batches.map((b) => <option key={b} value={`batch:${b}`}>{batchLabel(b)} batch</option>)}
              {full && TRACKS.map((t) => <option key={t.id} value={`track:${t.id}`}>{t.title}</option>)}
            </select>
          </div>
          <button className="btn-primary" onClick={send} disabled={create.isPending}>{create.isPending ? <Spinner /> : <Send size={16} />} Send to {reach}</button>
        </div>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-extrabold">Sent</h2>
      {list.isLoading ? <PageLoader /> : !list.data?.length ? (
        <Empty icon={<Megaphone />} title="No announcements yet" />
      ) : (
        <div className="flex flex-col gap-3">
          <AnimatePresence initial={false}>
            {list.data.map((a) => (
              <motion.div key={a.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, height: 0 }} className="card p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">{a.title}</div>
                    {a.body && <p className="mt-1 text-sm whitespace-pre-wrap text-ink-200">{a.body}</p>}
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-ink-400">
                      <span className="chip bg-white/5 text-ink-300">{audienceText(a)}</span>
                      <span>{timeAgo(a.created_at)}</span>
                      {a.created_by && names.get(a.created_by) && <span>by {names.get(a.created_by)}</span>}
                    </div>
                  </div>
                  {(full || (a.audience === 'batch' && batches.includes(a.audience_value as Batch))) && (
                    <button className="rounded-lg p-2 text-ink-400 hover:bg-rose-500/10 hover:text-rose-300" onClick={() => setConfirm(a)} aria-label="Delete announcement"><Trash2 size={16} /></button>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {list.hasNextPage && (
            <button className="btn-ghost mx-auto" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>{list.isFetchingNextPage && <Spinner />} Load older</button>
          )}
        </div>
      )}

      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="Delete announcement?">
        <p className="text-sm text-ink-300">It disappears from students’ home screens. Notifications already delivered stay on their phones.</p>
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
