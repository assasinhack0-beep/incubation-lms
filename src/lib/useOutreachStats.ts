import { useMemo } from 'react'
import { dayKey, streak, touches } from './progress'
import type { OutreachLog } from './types'

/** Last-7-day touches, reply rate, clients, 100-a-day streak, and a 14-day chart. */
export function useOutreachStats(logs: OutreachLog[]) {
  const stats = useMemo(() => {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 6)
    const last7 = logs.filter((l) => l.day >= dayKey(cutoff))
    const t7 = last7.reduce((a, l) => a + touches(l), 0)
    const all = logs.reduce((a, l) => a + touches(l), 0)
    const rAll = logs.reduce((a, l) => a + l.replies, 0)
    return {
      t7,
      replyRate: all ? (rAll / all) * 100 : 0,
      clients: logs.reduce((a, l) => a + l.clients, 0),
      streak: streak(logs.filter((l) => touches(l) >= 100).map((l) => l.day)),
    }
  }, [logs])

  const chart = useMemo(() => {
    const out: { day: string; log?: OutreachLog }[] = []
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i)
      const k = dayKey(d)
      out.push({ day: k, log: logs.find((l) => l.day === k) })
    }
    return out
  }, [logs])
  return { stats, chart }
}
