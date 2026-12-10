import { daysText, time12 } from './attendance'
import type { StudentTiming, TimingDay } from './types'

/** Item 16 helpers: wording for a student's own timing. Times are HH:MM (24 h), Pakistan time. */

const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null)

/** Days with the same times grouped: "Mon–Thu 4:30 PM (late after 4:45 PM), leaves 8:00 PM". */
export function timingText(days: Pick<TimingDay, 'dow' | 'arrive' | 'late_after' | 'leave_at'>[]) {
  const groups = new Map<string, number[]>()
  for (const d of days) {
    const k = [hhmm(d.arrive), hhmm(d.late_after), hhmm(d.leave_at)].join('|')
    groups.set(k, [...(groups.get(k) ?? []), d.dow])
  }
  return [...groups.entries()]
    .sort((a, b) => Math.min(...a[1]) - Math.min(...b[1]))
    .map(([k, dows]) => {
      const [arrive, late, leave] = k.split('|')
      return `${daysText(dows)} ${time12(arrive)}${late && late !== arrive ? ` (late after ${time12(late)})` : ''}${leave ? `, leaves ${time12(leave)}` : ''}`
    })
    .join('; ')
}

const fmtDay = (d: string) => new Date(`${d}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** "from 1 Jan until 30 Jun" / "until 30 Jun" / "" */
export function rangeText(t: Pick<StudentTiming, 'valid_from' | 'valid_to'>) {
  return [t.valid_from && `from ${fmtDay(t.valid_from)}`, t.valid_to && `until ${fmtDay(t.valid_to)}`].filter(Boolean).join(' ')
}

/** Is the timing in its date range on this day (YYYY-MM-DD)? */
export function timingActive(t: Pick<StudentTiming, 'valid_from' | 'valid_to'>, day: string) {
  return (!t.valid_from || day >= t.valid_from) && (!t.valid_to || day <= t.valid_to)
}

/** Over (ended), so the batch timing applies again. */
export const timingEnded = (t: Pick<StudentTiming, 'valid_to'>, today: string) => !!t.valid_to && t.valid_to < today
