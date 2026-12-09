import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Settings } from 'lucide-react'
import { useAppConfig, useAttendance, useOverview } from '../../../lib/queries'
import { daysText, monthEnd, monthStart, pkDay, time12 } from '../../../lib/attendance'
import type { OverviewRow } from '../../../lib/types'
import { errorMessage } from '../../../lib/supabase'
import { PageHeader } from '../../../components/Layout'
import { Empty, PageLoader, cx } from '../../../components/ui'
import { Segment } from '../../../components/Segment'
import { OverrideModal } from '../../../components/attendance'
import { DayView } from './DayView'
import { MonthView } from './MonthView'
import { groupByStudent } from './shared'
import { LeavePanel } from './LeavePanel'

export default function AdminAttendance() {
  const cfg = useAppConfig()
  const overview = useOverview()
  const today = cfg.data?.today ?? pkDay()
  const [tab, setTab] = useState<'day' | 'month'>('day')
  const [batch, setBatch] = useState<'all' | 'boys' | 'girls'>('all')
  const [day, setDay] = useState(today)
  const [month, setMonth] = useState(monthStart(today))
  const viewMonth = tab === 'day' ? monthStart(day) : month
  const att = useAttendance('all', viewMonth, monthEnd(viewMonth), !!cfg.data?.att_configured)
  const [edit, setEdit] = useState<{ s: OverviewRow; day: string } | null>(null)

  const students = useMemo(
    () => (overview.data ?? []).filter((r) => r.role === 'student' && r.is_active && (batch === 'all' || r.batch === batch)).sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [overview.data, batch],
  )
  const byStudent = useMemo(() => groupByStudent(att.data ?? []), [att.data])
  const names = useMemo(() => new Map((overview.data ?? []).map((r) => [r.id, r.full_name])), [overview.data])

  if (cfg.isLoading || overview.isLoading) return <PageLoader />
  if (overview.error) return <Empty icon="⚠️" title="Could not load" text={errorMessage(overview.error)} />
  const c = cfg.data
  if (!c?.att_configured) {
    return (
      <div>
        <PageHeader title="Attendance" />
        <Empty icon="📍" title="Set the attendance location first" text="Go to the center, open Settings → Attendance location, and tap “Use my current location”.">
          <Link to="/admin/settings" className="btn-primary"><Settings size={16} /> Open Settings</Link>
        </Empty>
      </div>
    )
  }

  return (
    <div>
      <PageHeader title="Attendance" subtitle={`${c.att_place || 'Center'} · ${c.att_radius_m} m radius · ${daysText(c.att_days)}${c.att_start || c.att_end ? ` · ${time12(c.att_start) || '…'}–${time12(c.att_end) || '…'}` : ''}`}>
        <button className="btn-ghost" onClick={() => att.refetch()} disabled={att.isFetching}><RefreshCw size={16} className={cx(att.isFetching && 'animate-spin')} /> Refresh</button>
      </PageHeader>

      <LeavePanel names={names} />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Segment value={tab} onChange={setTab} options={[['day', 'Day'], ['month', 'Month']]} />
        <Segment value={batch} onChange={setBatch} options={[['all', 'All'], ['boys', 'Boys'], ['girls', 'Girls']]} />
      </div>

      {tab === 'day' ? (
        <DayView day={day} setDay={setDay} today={today} students={students} byStudent={byStudent} cfg={c} onEdit={(s) => setEdit({ s, day })} loading={att.isLoading} />
      ) : (
        <MonthView month={month} setMonth={setMonth} today={today} students={students} byStudent={byStudent} cfg={c} onEdit={(s, d) => setEdit({ s, day: d })} />
      )}

      <OverrideModal
        open={!!edit}
        onClose={() => setEdit(null)}
        studentId={edit?.s.id ?? ''}
        studentName={edit?.s.full_name ?? ''}
        day={edit?.day ?? today}
        current={edit ? byStudent.get(edit.s.id)?.get(edit.day) : undefined}
      />
    </div>
  )
}
