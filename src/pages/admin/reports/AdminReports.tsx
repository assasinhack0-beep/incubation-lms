import { useMemo, useState } from 'react'
import { errorMessage } from '../../../lib/errors'
import { TRACKS, TRACK_BY_ID, type TrackId } from '../../../content'
import { REPORTS_MISSING, useOverview, useReportSummary } from '../../../lib/queries'
import { useTracks } from '../../../lib/useTracks'
import { pctText } from '../../../lib/attendance'
import { downloadCsv } from '../../../lib/csv'
import { batchLabel } from '../../../lib/perms'
import { PageHeader } from '../../../components/Layout'
import { useBatchFilter } from '../../../components/BatchFilter'
import { Empty, PageLoader } from '../../../components/ui'
import { Kpi, MissingSql, ReportBar, useReportMonth } from '../../../components/reports/ReportBar'
import { buildLines, summaryCsv, totals } from './summaryLines'
import { useTimingOf } from '../../../lib/queries/timing'
import { SummaryTable } from './SummaryTable'
import { useTitle } from '../../../lib/useTitle'

/** All students the trainer looks after, for one month: progress, attendance, reviews, outreach, AI. */
export default function AdminReports() {
  useTitle('Reports')
  const r = useReportMonth()
  const overview = useOverview()
  const sum = useReportSummary(r.from, r.to)
  const { batch, node } = useBatchFilter()
  const [field, setField] = useState<'all' | TrackId>('all')

  const students = useMemo(() => (overview.data ?? [])
    .filter((p) => p.role === 'student' && (batch === 'all' || p.batch === batch) && (field === 'all' || p.track_id === field)),
  [overview.data, batch, field])
  const { tracks, loading } = useTracks(students.map((s) => s.track_id))
  const timingOf = useTimingOf()
  const lines = useMemo(() => buildLines(students, tracks, sum.data), [students, tracks, sum.data])
  const tot = totals(lines)

  const scope = [batch === 'all' ? 'All batches' : `${batchLabel(batch)} batch`, field === 'all' ? 'all fields' : TRACK_BY_ID[field].title].join(' · ')
  const fileBase = `report-${r.month.slice(0, 7)}${batch === 'all' ? '' : `-${batch}`}${field === 'all' ? '' : `-${field}`}`

  if (overview.isLoading || loading) return <PageLoader />
  return (
    <div className="report">
      <PageHeader title="Reports" subtitle={`${r.label} · ${scope}`} />
      <ReportBar r={r} pdfTitle={fileBase} onCsv={sum.data ? () => downloadCsv(`${fileBase}.csv`, summaryCsv(lines, timingOf)) : undefined}>
        {node}
        <select className="input w-auto" value={field} onChange={(e) => setField(e.target.value as TrackId | 'all')} aria-label="Field">
          <option value="all">All fields</option>
          {TRACKS.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
      </ReportBar>
      {sum.error?.message === REPORTS_MISSING ? <MissingSql /> : sum.error ? (
        <div className="card p-4 text-sm text-rose-300">Could not load the report. {errorMessage(sum.error)}</div>
      ) : lines.length === 0 ? (
        <Empty icon="chart" title="No students match these filters" />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi label="Students" value={tot.students} />
            <Kpi label="Attendance" value={pctText(tot.attPct)} sub={`${tot.late} late days`} />
            <Kpi label="Tasks done" value={tot.tasks} sub="this month" />
            <Kpi label="Reviews" value={tot.ok + tot.changes} sub={`${tot.ok} approved · ${tot.changes} changes`} />
            <Kpi label="Outreach" value={tot.touches} sub={`${tot.replies} replies · ${tot.clients} clients`} />
            <Kpi label="AI decisions" value={tot.ai} />
          </div>
          {sum.isLoading ? <PageLoader /> : <SummaryTable lines={lines} m={r.month.slice(0, 7)} />}
          <p className="print-muted mt-3 text-xs text-ink-400">
            Progress, level and XP are all-time; the other numbers are for {r.label}. Attendance % = (present + late) ÷ (present + late + absent), leave days not counted.
          </p>
        </>
      )}
      <style>{'@media print { @page { size: A4 landscape; } }'}</style>
    </div>
  )
}
