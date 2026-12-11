import { useEffect, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { Check, CheckCheck, Megaphone } from 'lucide-react'
import { useMarkAnnouncementsRead, useMyAnnouncements } from '../lib/queries'
import { timeAgo } from '../lib/progress'

/**
 * Announcements addressed to me, last 30 days, newest first (one request, read state from the database).
 * Students: on the home screen; what they have seen is marked read after a moment.
 * Trainers: a dashboard card with an unread count and "Mark as read".
 */
export function AnnouncementsFeed({ staff = false }: { staff?: boolean }) {
  const q = useMyAnnouncements()
  const mark = useMarkAnnouncementsRead()
  const [all, setAll] = useState(false)
  const items = q.data ?? []
  const unread = items.filter((a) => !a.is_read)
  const first = staff ? 3 : 2
  const shown = all ? items : items.slice(0, first)

  // Students: seen = read. Kept "New" on screen for this visit; the next visit shows it as read.
  const [fresh] = useState(() => new Set<string>())
  const seenIds = staff ? '' : shown.filter((a) => !a.is_read).map((a) => a.id).join(',')
  useEffect(() => {
    if (!seenIds) return
    const ids = seenIds.split(',')
    ids.forEach((id) => fresh.add(id))
    const t = setTimeout(() => mark.mutate(ids), 1500)
    return () => clearTimeout(t)
  }, [seenIds]) // mark and fresh are stable

  if (!items.length) return null
  return (
    <m.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mt-5 p-4 sm:p-5" data-testid="announcements">
      <div className="mb-2 flex items-center gap-2 font-bold">
        <Megaphone size={17} className="text-fuchsia-300" /> Announcements
        {staff && unread.length > 0 && <span className="chip bg-fuchsia-500/20 text-fuchsia-200" data-testid="unread-count">{unread.length} unread</span>}
        {staff && unread.length > 1 && (
          <button className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-ink-300 hover:text-ink-100" onClick={() => mark.mutate(unread.map((a) => a.id))}>
            <CheckCheck size={14} /> Mark all read
          </button>
        )}
      </div>
      <div className="flex flex-col">
        <AnimatePresence initial={false}>
          {shown.map((a) => {
            const isNew = !a.is_read || fresh.has(a.id)
            return (
              <m.div key={a.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden border-t border-white/[0.05] first:border-t-0">
                <div className="py-3" data-testid="announcement">
                  <div className="flex flex-wrap items-center gap-2">
                    {isNew && (
                      <m.span className="chip bg-fuchsia-500/20 text-fuchsia-200" animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 1.6, repeat: 3 }}>New</m.span>
                    )}
                    <span className="font-semibold">{a.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-ink-400">{a.sender ? `${a.sender} · ` : ''}{timeAgo(a.created_at)}</span>
                  </div>
                  {a.body && <p className="mt-1 text-sm whitespace-pre-wrap text-ink-300">{a.body}</p>}
                  {staff && !a.is_read && (
                    <button className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-ink-300 hover:text-ink-100" onClick={() => mark.mutate([a.id])}>
                      <Check size={13} /> Mark as read
                    </button>
                  )}
                </div>
              </m.div>
            )
          })}
        </AnimatePresence>
      </div>
      {items.length > first && (
        <button className="mt-1 text-xs font-semibold text-ink-300 hover:text-white" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `Show all ${items.length}`}
        </button>
      )}
    </m.section>
  )
}
