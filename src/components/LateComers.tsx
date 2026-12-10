import { m } from 'motion/react'
import { useLateComers } from '../lib/queries'
import { LateBadge } from './LateBadge'
import { AlarmClock } from 'lucide-react'

/** Student home: this month's late comers in the student's batch (themselves highlighted). */
export function LateComers({ meId }: { meId: string }) {
  const q = useLateComers()
  const list = q.data ?? []
  if (!list.length) return null
  const me = list.find((x) => x.student_id === meId)
  return (
    <m.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mt-5 border-orange-400/20 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 font-bold"><AlarmClock size={16} className="text-amber-300" /> Late comers this month</div>
      {me && <p className="mt-1 text-sm text-orange-200">You were late {me.lates} times this month. Arrive before the late time to lose the badge next month.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {list.map((x) => (
          <span key={x.student_id} className="flex items-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-1.5 text-sm">
            <span className={x.student_id === meId ? 'font-bold text-white' : 'text-ink-200'}>{x.full_name}</span>
            <LateBadge lates={x.lates} />
            <span className="text-xs text-ink-400">×{x.lates}</span>
          </span>
        ))}
      </div>
    </m.section>
  )
}
