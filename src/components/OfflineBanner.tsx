import { useEffect, useRef, useSyncExternalStore } from 'react'
import { onlineManager, useMutationState, useQueryClient } from '@tanstack/react-query'
import { CloudOff } from 'lucide-react'
import { toast } from 'sonner'

const subscribe = (cb: () => void) => onlineManager.subscribe(cb)
const isOnline = () => onlineManager.isOnline()

/** Item 15: a thin bar while the connection is gone. Back online: the reads that failed are fetched
 *  again and queued task ticks are sent (TanStack Query resumes paused writes by itself). */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, isOnline, () => true)
  const qc = useQueryClient()
  const queued = useMutationState({ filters: { predicate: (m) => m.state.isPaused } }).length
  const wasOffline = useRef(false)

  useEffect(() => {
    if (!online) { wasOffline.current = true; return }
    if (!wasOffline.current) return
    wasOffline.current = false
    void qc.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' })
    toast.success('Back online', { id: 'online', duration: 2500 })
  }, [online, qc])

  if (online) return null
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink-100 px-4 py-2 text-center text-sm font-medium text-ink-950 shadow-lg">
      <CloudOff size={16} className="shrink-0" />
      <span>
        You're offline. We'll reconnect by ourselves.
        {queued > 0 && ` ${queued === 1 ? '1 change' : `${queued} changes`} will be saved when you're back.`}
      </span>
    </div>
  )
}
