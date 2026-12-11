import { useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { toast } from 'sonner'
import { Check, X } from 'lucide-react'
import { useDecideLeave, useLeaveRequests } from '../../../lib/queries'
import { errorMessage } from '../../../lib/supabase'
import { timeAgo } from '../../../lib/progress'
import type { LeaveRequest } from '../../../lib/types'
import { LeaveStatusChip, leaveDays } from '../../../components/attendance'

import { Busy } from '../../../components/Busy'

/** Pending leave requests (approve / reject with a note) and the last 30 days of decisions. */
export function LeavePanel({ names }: { names: Map<string, string> }) {
  const q = useLeaveRequests('staff')
  const [showDone, setShowDone] = useState(false)
  const rows = q.data ?? []
  const pending = rows.filter((r) => r.status === 'pending')
  const done = rows.filter((r) => r.status !== 'pending')
  if (!rows.length) return null
  return (
    <section className="card mb-5 p-4 sm:p-5">
      <div className="mb-2 flex items-center gap-2 font-bold">
        Leave requests {pending.length > 0 && <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs text-amber-200">{pending.length} waiting</span>}
        {done.length > 0 && <button className="ml-auto text-xs font-semibold text-ink-400 hover:text-white" onClick={() => setShowDone((v) => !v)}>{showDone ? 'Hide decided' : `Decided (${done.length})`}</button>}
      </div>
      {!pending.length && <p className="text-sm text-ink-400">Nothing waiting.</p>}
      <AnimatePresence initial={false}>
        {pending.map((r) => <PendingRow key={r.id} r={r} name={names.get(r.student_id) ?? 'Student'} />)}
      </AnimatePresence>
      {showDone && (
        <ul className="mt-3 flex flex-col divide-y divide-white/[0.05] border-t border-white/[0.06] pt-2">
          {done.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate"><b>{names.get(r.student_id) ?? 'Student'}</b> · {leaveDays(r.day_from, r.day_to)} · <span className="text-ink-400">{r.reason}</span></span>
              <LeaveStatusChip status={r.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function PendingRow({ r, name }: { r: LeaveRequest; name: string }) {
  const decide = useDecideLeave()
  const [note, setNote] = useState('')
  const go = (approve: boolean) =>
    decide.mutate({ id: r.id, approve, note }, {
      onSuccess: () => toast.success(approve ? `Leave approved for ${name}` : `Leave not approved for ${name}`),
      onError: (e) => toast.error(errorMessage(e)),
    })
  return (
    <m.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="border-t border-white/[0.05] py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <b>{name}</b><span className="font-semibold text-ink-200">{leaveDays(r.day_from, r.day_to)}</span>
        <span className="text-xs text-ink-400">asked {timeAgo(r.created_at)}</span>
      </div>
      <p className="mt-1 text-sm whitespace-pre-wrap text-ink-300">{r.reason}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input className="input min-w-40 flex-1 py-2" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Note to the student (needed to reject)" aria-label="Note" />
        <button className="btn bg-emerald-500 py-2 text-paper hover:bg-emerald-600" onClick={() => go(true)} disabled={decide.isPending}><Busy busy={decide.isPending} text="Saving…" icon={<Check size={15} />}>Approve</Busy></button>
        <button className="btn-danger py-2" onClick={() => go(false)} disabled={decide.isPending}><X size={15} /> Reject</button>
      </div>
    </m.div>
  )
}
