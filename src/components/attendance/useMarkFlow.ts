import { useState } from 'react'
import { toast } from 'sonner'
import { useMarkAttendance, useTimeOut } from '../../lib/queries'
import { clock, getBestPosition, hoursText } from '../../lib/attendance'
import { errorMessage } from '../../lib/supabase'
import type { AppConfig } from '../../lib/types'
import { burst } from '../celebrate'

export type Phase = 'idle' | 'locating' | 'sending'

/** Locate the phone, send the fix to the server (mark in, or time out), celebrate or show why it failed. */
export function useMarkFlow(c: AppConfig | undefined, colors: [string, string]) {
  const mark = useMarkAttendance()
  const out = useTimeOut()
  const [phase, setPhase] = useState<Phase>('idle')
  const [err, setErr] = useState<string | null>(null)

  const run = async (e: React.MouseEvent, kind: 'in' | 'out') => {
    if (!c) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setErr(null)
    setPhase('locating')
    try {
      const fix = await getBestPosition(Math.min(c.att_radius_m / 2, 30))
      setPhase('sending')
      if (kind === 'out') {
        const r = await out.mutateAsync(fix)
        const h = hoursText(r.minutes)
        if (r.left_early) toast.warning(`Timed out at ${clock(r.left_at)}${h && ` (${h})`}. That is before ${r.end_time ? 'your end time' : 'class ends'}, so it counts as left early.`)
        else toast.success(`Timed out at ${clock(r.left_at)}${h && ` · ${h} today`}`)
        return
      }
      const res = await mark.mutateAsync(fix)
      burst([...colors, '#ffffff'], { x: (rect.left + rect.width / 2) / innerWidth, y: (rect.top + rect.height / 2) / innerHeight })
      toast.success(`Attendance marked (${res.distance_m} m from ${c.att_place || 'the center'})`)
    } catch (e2) {
      setErr(errorMessage(e2))
    } finally {
      setPhase('idle')
    }
  }
  return { phase, err, setErr, go: (e: React.MouseEvent) => run(e, 'in'), goOut: (e: React.MouseEvent) => run(e, 'out') }
}
