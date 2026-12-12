import { Link } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { useCan } from '../../../lib/perms'
import { usePendingSignups } from '../../../lib/signup'

/** Item 22: dashboard card when self sign-ups wait for approval (staff who can add students). */
export function SignupAlert() {
  const { can } = useCan()
  const q = usePendingSignups(can('students.create'))
  const n = q.data?.length ?? 0
  if (!n) return null
  return (
    <Link to="/admin/users?tab=signups" className="card mt-4 flex items-center gap-3 border-amber-400/30 bg-amber-400/[0.06] p-4 transition hover:bg-amber-400/10" data-testid="signup-alert">
      <UserPlus className="text-amber-300" size={20} />
      <span className="flex-1 font-semibold">{n} new sign-up{n > 1 ? 's' : ''} waiting for approval.</span>
      <span className="text-sm font-bold text-amber-300">Open →</span>
    </Link>
  )
}
