import { Link } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import { useLeaveRequests } from '../../../lib/queries'
import { useCan } from '../../../lib/perms'

/** Dashboard card when leave requests are waiting (staff with the attendance permission). */
export function LeaveAlert() {
  const { can } = useCan()
  const q = useLeaveRequests('staff', can('attendance'))
  const n = (q.data ?? []).filter((r) => r.status === 'pending').length
  if (!n) return null
  return (
    <Link to="/admin/attendance" className="card mt-4 flex items-center gap-3 border-sky-400/30 bg-sky-400/[0.06] p-4 transition hover:bg-sky-400/10">
      <CalendarClock className="text-sky-300" size={20} />
      <span className="flex-1 font-semibold">{n} leave request{n > 1 ? 's' : ''} waiting for a decision.</span>
      <span className="text-sm font-bold text-sky-300">Open →</span>
    </Link>
  )
}
