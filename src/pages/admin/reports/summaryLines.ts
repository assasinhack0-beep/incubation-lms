import { rangeText, timingText } from '../../../lib/timing'
import { hoursText } from '../../../lib/attendance'
import type { StudentTiming } from '../../../lib/types'
import { TRACK_BY_ID, type Track, type TrackId } from '../../../content'
import { computeTrack, type TrackState } from '../../../lib/progress'
import type { OverviewRow, ReportSummaryRow } from '../../../lib/types'

export interface SummaryLine {
  p: OverviewRow
  st?: TrackState
  r?: ReportSummaryRow
  /** (present + late) ÷ (present + late + absent); null when nothing was tracked. */
  attPct: number | null
}

export function buildLines(students: OverviewRow[], tracks: Map<TrackId, Track>, sums: ReportSummaryRow[] | undefined): SummaryLine[] {
  const byId = new Map((sums ?? []).map((r) => [r.id, r]))
  return students.map((p) => {
    const t = p.track_id ? tracks.get(p.track_id) : undefined
    const r = byId.get(p.id)
    const worked = r ? r.att_present + r.att_absent : 0
    return { p, r, st: t ? computeTrack(t, new Set(p.done_ids)) : undefined, attPct: worked ? r!.att_present / worked : null }
  })
}

export function totals(lines: SummaryLine[]) {
  const sum = (f: (r: ReportSummaryRow) => number) => lines.reduce((a, l) => a + (l.r ? f(l.r) : 0), 0)
  const present = sum((r) => r.att_present), absent = sum((r) => r.att_absent)
  return {
    students: lines.length,
    attPct: present + absent ? present / (present + absent) : null,
    late: sum((r) => r.att_late),
    tasks: sum((r) => r.tasks_done),
    ok: sum((r) => r.reviews_ok),
    changes: sum((r) => r.reviews_changes),
    touches: sum((r) => r.touches),
    replies: sum((r) => r.replies),
    clients: sum((r) => r.clients),
    ai: sum((r) => r.ai_approve + r.ai_changes),
  }
}

/** " · 42h 10m · 2 left early · 1 no time-out" (time-out SQL; empty before it). */
export const outText = (r?: ReportSummaryRow) =>
  !r || r.att_minutes == null ? '' : `${r.att_minutes ? ` · ${hoursText(r.att_minutes)}` : ''}${r.early_leaves ? ` · ${r.early_leaves} left early` : ''}${r.no_time_out ? ` · ${r.no_time_out} no time-out` : ''}`

const pct = (v: number | null | undefined) => (v == null ? '' : Math.round(v * 100))

export function summaryCsv(lines: SummaryLine[], timingOf: (id: string) => StudentTiming | undefined = () => undefined): unknown[][] {
  const head = ['Name', 'Username', 'Email', 'Batch', 'Field', 'Status', 'Current level', 'Levels done', 'Progress %', 'XP',
    'Placed at level', 'Tasks done (month)', 'Approved (month)', 'Changes requested (month)', 'Present (incl. late)', 'Late', 'Absent', 'Leave days',
    'Leave requests', 'Attendance %', 'Hours at center', 'Left early', 'No time-out', 'Outreach touches', 'Replies', 'Calls', 'Clients', 'Outreach days', 'AI approved', 'AI changes', 'Custom timing']
  return [head, ...lines.map(({ p, st, r, attPct }) => [
    p.full_name, p.username ?? '', p.email ?? '', p.batch ?? '', p.track_id ? TRACK_BY_ID[p.track_id].title : '', p.is_active ? 'Active' : 'Paused',
    st ? st.levels[st.currentIndex].level.number : '', st?.completedLevels ?? '', pct(st?.pct), st?.xp ?? '',
    r?.placed_level ?? '', r?.tasks_done, r?.reviews_ok, r?.reviews_changes, r?.att_present, r?.att_late, r?.att_absent, r?.att_leave,
    r?.leave_requests, pct(attPct), r?.att_minutes != null ? +(r.att_minutes / 60).toFixed(2) : '', r?.early_leaves ?? '', r?.no_time_out ?? '', r?.touches, r?.replies, r?.calls, r?.clients, r?.outreach_days, r?.ai_approve, r?.ai_changes,
    (() => { const t = timingOf(p.id); return t ? `${timingText(t.days)}${rangeText(t) ? `, ${rangeText(t)}` : ''}` : '' })(),
  ])]
}
