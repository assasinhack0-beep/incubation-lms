import { useState } from 'react'
import { toast } from 'sonner'
import { useMarkAttendance } from '../../lib/queries'
import { getBestPosition } from '../../lib/attendance'
import { errorMessage } from '../../lib/supabase'
import type { AppConfig } from '../../lib/types'
import { burst } from '../celebrate'

export type Phase = 'idle' | 'locating' | 'sending'

/** Locate the phone, send the fix to the server, celebrate or show why it failed. */
export function useMarkFlow(c: AppConfig | undefined, colors: [string, string]) {
  const mark = useMarkAttendance()
  const [phase, setPhase] = useState<Phase>('idle')
  const [err, setErr] = useState<string | null>(null)

  const go = async (e: React.MouseEvent) => {
    if (!c) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setErr(null)
    setPhase('locating')
    try {
      const fix = await getBestPosition(Math.min(c.att_radius_m / 2, 30))
      setPhase('sending')
      const res = await mark.mutateAsync(fix)
      burst([...colors, '#ffffff'], { x: (rect.left + rect.width / 2) / innerWidth, y: (rect.top + rect.height / 2) / innerHeight })
      toast.success(`Attendance marked ✅ (${res.distance_m} m from ${c.att_place || 'the center'})`)
    } catch (e2) {
      setErr(errorMessage(e2))
    } finally {
      setPhase('idle')
    }
  }
  return { phase, err, setErr, go }
}
