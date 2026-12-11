import { Bug } from 'lucide-react'
import { useClientErrors } from '../lib/queries/paged'
import { Empty, PageLoader } from './ui'
import { errorMessage } from '../lib/errors'
import { Busy } from './Busy'

const KIND: Record<string, string> = { crash: 'Page crash', request: 'Request failed', error: 'Error' }
const when = (s: string) => new Date(s).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

/** Audit log → App errors: what went wrong for people, newest first. Kept 30 days. */
export function ClientErrors() {
  const q = useClientErrors(true)
  if (q.isLoading) return <PageLoader />
  if (q.error) return <div className="card p-4 text-sm text-rose-300">Could not load app errors. {errorMessage(q.error)}</div>
  const rows = q.data ?? []
  if (rows.length === 0) return <Empty icon={<Bug size={24} />} title="No app errors" text="When something unexpected breaks for a student or trainer, it shows up here (page and message only)." />
  return (
    <>
      <div className="card divide-y divide-white/[0.05]">
        {rows.map((r) => (
          <div key={r.id} className="flex gap-3 p-3 sm:p-4">
            <Bug size={16} className="mt-0.5 shrink-0 text-rose-300" />
            <div className="min-w-0 flex-1 text-sm">
              <div><b>{r.user_name ?? 'Someone'}</b> on <code className="font-mono text-xs">{r.route}</code>{' '}
                <span className="text-xs text-ink-400">· {KIND[r.kind] ?? r.kind}{r.hits > 1 && ` · ${r.hits} times`}</span></div>
              <div className="mt-0.5 font-mono text-xs break-words text-ink-300">{r.message}</div>
            </div>
            <time className="shrink-0 text-xs text-ink-400" dateTime={r.last_at} title={r.hits > 1 ? `First ${when(r.at)}` : undefined}>{when(r.last_at)}</time>
          </div>
        ))}
      </div>
      {q.hasNextPage && (
        <button className="btn-ghost mx-auto mt-4 flex" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          <Busy busy={q.isFetchingNextPage} text="Loading…">Load more</Busy>
        </button>
      )}
    </>
  )
}
