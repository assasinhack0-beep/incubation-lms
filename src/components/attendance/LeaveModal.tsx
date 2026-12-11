import { useState } from 'react'
import { toast } from 'sonner'
import { CalendarPlus, X } from 'lucide-react'
import { useCancelLeave, useLeaveRequests, useRequestLeave } from '../../lib/queries'
import { addDays, pkDay } from '../../lib/attendance'
import { errorMessage } from '../../lib/supabase'
import { Modal } from '../ui'
import { Err, Form, FormError } from '../Form'
import { LeaveStatusChip, leaveDays } from './leaveText'
import { Busy } from '../Busy'

/** Student: ask for leave (one day or a range) and see / cancel earlier requests. */
export function LeaveModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const today = pkDay()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [reason, setReason] = useState('')
  const ask = useRequestLeave()
  const cancel = useCancelLeave()
  const mine = useLeaveRequests('mine', open)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    ask.mutate({ from, to, reason }, {
      onSuccess: () => { toast.success('Request sent to your trainer'); setReason('') },
    })
  }

  return (
    <Modal open={open} onClose={onClose} title="Request leave">
      <Form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="lv-from">First day</label><input id="lv-from" type="date" className="input" value={from} min={addDays(today, -7)} max={addDays(today, 60)} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value) }} required /><Err for="lv-from" /></div>
          <div><label className="label" htmlFor="lv-to">Last day</label><input id="lv-to" type="date" className="input" value={to} min={from} max={addDays(today, 60)} onChange={(e) => setTo(e.target.value)} required /><Err for="lv-to" /></div>
        </div>
        <div>
          <label className="label" htmlFor="lv-reason">Reason</label>
          <textarea id="lv-reason" className="input min-h-20" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} minLength={3} required placeholder="e.g. Family wedding in Multan" />
          <Err for="lv-reason" />
        </div>
        <FormError text={ask.error ? errorMessage(ask.error) : ''} />
        <button className="btn-primary" disabled={ask.isPending}><Busy busy={ask.isPending} text="Sending…" icon={<CalendarPlus size={16} />}>Send request</Busy></button>
      </Form>

      {!!mine.data?.length && (
        <div className="mt-6">
          <div className="mb-2 text-xs font-bold tracking-wide text-ink-400 uppercase">Your requests</div>
          <ul className="flex flex-col divide-y divide-white/[0.05]">
            {mine.data.map((r) => (
              <li key={r.id} className="flex items-start gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{leaveDays(r.day_from, r.day_to)}</div>
                  <div className="truncate text-xs text-ink-400">{r.reason}</div>
                  {r.decision_note && <div className="mt-0.5 text-xs text-ink-300">Trainer: “{r.decision_note}”</div>}
                </div>
                <LeaveStatusChip status={r.status} />
                {r.status === 'pending' && (
                  <button type="button" className="rounded-lg p-1 text-ink-400 hover:bg-white/10 hover:text-white" aria-label="Cancel request" title="Cancel request"
                    onClick={() => cancel.mutate(r.id, { onError: (err) => toast.error(errorMessage(err)) })}><X size={14} /></button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}
