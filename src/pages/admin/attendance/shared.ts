import type { AppConfig, AttendanceRow, OverviewRow } from '../../../lib/types'
import { pkDay } from '../../../lib/attendance'

export const joinedDay = (s: OverviewRow) => pkDay(new Date(s.created_at))

export type ViewProps = {
  today: string
  students: OverviewRow[]
  byStudent: Map<string, Map<string, AttendanceRow>>
  cfg: AppConfig
}

/** Group attendance rows by student, then by day. */
export function groupByStudent(rows: AttendanceRow[]) {
  const m = new Map<string, Map<string, AttendanceRow>>()
  for (const r of rows) {
    if (!m.has(r.student_id)) m.set(r.student_id, new Map())
    m.get(r.student_id)!.set(r.day, r)
  }
  return m
}
