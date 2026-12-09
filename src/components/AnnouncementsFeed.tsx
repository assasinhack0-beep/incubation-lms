import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Megaphone } from 'lucide-react'
import { useAnnouncements } from '../lib/queries'
import { timeAgo } from '../lib/progress'

/** Student home: announcements from the last 30 days, newest first; unseen ones glow. */
export function AnnouncementsFeed({ userId }: { userId: string }) {
  const q = useAnnouncements()
  const key = `ann-seen:${userId}`
  const [seen] = useState(() => new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]')))
  const [all, setAll] = useState(false)
  const items = (q.data ?? []).filter((a) => Date.now() - new Date(a.created_at).getTime() < 30 * 86400000)

  useEffect(() => {
    const rows = q.data
    if (!rows?.length) return
    const t = setTimeout(() => localStorage.setItem(key, JSON.stringify(rows.map((a) => a.id))), 1500)
    return () => clearTimeout(t)
  }, [q.data, key])

  if (!items.length) return null
  const shown = all ? items : items.slice(0, 2)
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mt-5 p-4 sm:p-5">
      <div className="mb-2 flex items-center gap-2 font-bold"><Megaphone size={17} className="text-fuchsia-300" /> Announcements</div>
      <div className="flex flex-col">
        <AnimatePresence initial={false}>
          {shown.map((a) => {
            const fresh = !seen.has(a.id)
            return (
              <motion.div key={a.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden border-t border-white/[0.05] first:border-t-0">
                <div className="py-3">
                  <div className="flex items-center gap-2">
                    {fresh && (
                      <motion.span className="chip bg-fuchsia-500/20 text-fuchsia-200" animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 1.6, repeat: 3 }}>New</motion.span>
                    )}
                    <span className="font-semibold">{a.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-ink-400">{timeAgo(a.created_at)}</span>
                  </div>
                  {a.body && <p className="mt-1 text-sm whitespace-pre-wrap text-ink-300">{a.body}</p>}
                </div>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
      {items.length > 2 && (
        <button className="mt-1 text-xs font-semibold text-ink-300 hover:text-white" onClick={() => setAll((v) => !v)}>
          {all ? 'Show less' : `Show all ${items.length}`}
        </button>
      )}
    </motion.section>
  )
}
