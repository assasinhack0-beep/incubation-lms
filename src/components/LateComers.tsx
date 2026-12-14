import { m } from 'motion/react'
import { AlarmClock, LogOut } from 'lucide-react'
import { useEarlyLeavers, useLateComers } from '../lib/queries'
import { LateBadge } from './LateBadge'
import { EarlyBadge } from './EarlyBadge'

/** Student home: this month's late comers and early leavers in the student's batch (themselves highlighted). */
export function LateComers({ meId }: { meId: string }) {
  const late = useLateComers().data ?? []
  const early = useEarlyLeavers().data ?? []
  const meL = late.find((x) => x.student_id === meId)
  const meE = early.find((x) => x.student_id === meId)
  return (
    <>
      {late.length > 0 && (
        <m.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mt-5 border-orange-400/20 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2 font-bold"><AlarmClock size={16} className="text-amber-300" /> Late comers this month</div>
          {meL && <p className="mt-1 text-sm text-orange-200">You were late {meL.lates} times this month. Arrive before the late time to lose the badge next month.</p>}
          <People list={late.map((x) => ({ id: x.student_id, name: x.full_name, n: x.lates, badge: <LateBadge lates={x.lates} /> }))} meId={meId} />
        </m.section>
      )}
      {early.length > 0 && (
        <m.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="card mt-5 border-amber-400/20 p-4 sm:p-5" data-testid="early-leavers">
          <div className="flex flex-wrap items-center gap-2 font-bold"><LogOut size={16} className="text-amber-300" /> Leaves early this month</div>
          {meE && <p className="mt-1 text-sm text-amber-200">You timed out before your end time {meE.early} times this month. Stay until the end time to lose the badge next month.</p>}
          <People list={early.map((x) => ({ id: x.student_id, name: x.full_name, n: x.early, badge: <EarlyBadge early={x.early} /> }))} meId={meId} />
        </m.section>
      )}
    </>
  )
}

function People({ list, meId }: { list: { id: string; name: string; n: number; badge: React.ReactNode }[]; meId: string }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {list.map((x) => (
        <span key={x.id} className="flex max-w-full min-w-0 items-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-1.5 text-sm">
          <span className={x.id === meId ? 'truncate font-bold text-white' : 'truncate text-ink-200'}>{x.name}</span>
          {x.badge}
          <span className="text-xs text-ink-400">×{x.n}</span>
        </span>
      ))}
    </div>
  )
}
