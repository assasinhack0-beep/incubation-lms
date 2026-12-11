import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Bot, Eye, Lightbulb, RefreshCw } from 'lucide-react'
import { useMyWatch, useWatchRefresh } from '../../lib/queries'
import { errorMessage } from '../../lib/supabase'
import { timeAgo } from '../../lib/progress'
import type { WatchReason } from '../../lib/types'
import { Avatar, cx } from '../ui'
import { plain } from '../../lib/plain'
import { Busy } from '../Busy'

const TONE: Record<WatchReason['code'], string> = {
  absent: 'bg-rose-500/15 text-rose-300',
  idle: 'bg-amber-400/15 text-amber-300',
  late: 'bg-orange-500/15 text-orange-300',
  rejected: 'bg-fuchsia-500/15 text-fuchsia-300',
  outreach: 'bg-sky-500/15 text-sky-300',
}

/** "Student watch": who is slipping and why, from tonight's report (AI summary when Groq is on). */
export function WatchCard() {
  const q = useMyWatch()
  const refresh = useWatchRefresh()
  if (q.data === undefined || q.error) return null // loading, or the watch SQL is not run yet
  const w = q.data
  const writing = w && (w.status === 'queued' || w.status === 'running')
  const run = () => refresh.mutate(undefined, { onSuccess: () => toast.success('Checking your students…'), onError: (e) => toast.error(errorMessage(e)) })

  return (
    <section id="watch" data-testid="watch-card" className="card mt-4 scroll-mt-24 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet-500/15 text-violet-300"><Eye size={18} /></span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">Student watch</div>
          <div className="text-xs text-ink-400">
            {w ? <>Checked {timeAgo(w.at)}{w.ai && <> · <Bot size={11} className="inline" /> AI summary</>}</> : 'Every evening: who is slipping and why'}
          </div>
        </div>
        <button className="btn-ghost text-sm" onClick={run} disabled={refresh.isPending || !!writing}>
          <Busy busy={refresh.isPending || !!writing} text={writing ? 'AI is writing…' : 'Checking…'} icon={<RefreshCw size={15} />}>Check now</Busy>
        </button>
      </div>
      {!w ? (
        <p className="mt-3 text-sm text-ink-300">No report yet. The first one comes tonight, or tap “Check now”.</p>
      ) : (
        <>
          {w.summary && <p data-testid="watch-summary" className="mt-3 text-sm text-ink-200">{plain(w.summary)}</p>}
          {w.items.length > 0 && (
            <ul className="mt-3 flex flex-col divide-y divide-white/[0.05]">
              {w.items.slice(0, 8).map((it) => (
                <li key={it.id}>
                  <Link to={`/admin/students/${it.id}`} className="flex gap-3 py-2.5 hover:bg-white/[0.02]">
                    <Avatar name={it.name} size={32} id={it.id} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold">{it.name}</span>
                        {it.batch && <span className="text-[11px] text-ink-400 capitalize">{it.batch}</span>}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {it.reasons.map((r) => <span key={r.code} className={cx('chip', TONE[r.code])}>{plain(r.text)}</span>)}
                      </div>
                      {it.note && <p className="mt-1 flex gap-1 text-xs text-ink-300"><Lightbulb size={12} className="mt-0.5 shrink-0 text-amber-300" /> {it.note}</p>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {w.items.length > 8 && <p className="mt-2 text-xs text-ink-400">+{w.items.length - 8} more in the list below.</p>}
        </>
      )}
    </section>
  )
}
