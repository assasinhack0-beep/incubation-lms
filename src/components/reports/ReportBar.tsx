import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Download, Printer } from 'lucide-react'
import { useAppConfig } from '../../lib/queries'
import { monthEnd, monthLabel, monthStart, pkDay, shiftMonth } from '../../lib/attendance'
import { printAs } from '../../lib/csv'

/** The report month lives in the URL (?m=2026-12) so links and reloads keep it. */
export function useReportMonth() {
  const cfg = useAppConfig()
  const today = cfg.data?.today ?? pkDay()
  const [params, setParams] = useSearchParams()
  const m = params.get('m')
  const month = m && /^\d{4}-\d{2}$/.test(m) && `${m}-01` <= today ? `${m}-01` : monthStart(today)
  const setMonth = (d: string) => setParams((p) => { p.set('m', d.slice(0, 7)); return p }, { replace: true })
  return { month, from: month, to: monthEnd(month), today, setMonth, label: monthLabel(month) }
}

export function ReportBar({ r, onCsv, pdfTitle, children }: { r: ReturnType<typeof useReportMonth>; onCsv?: () => void; pdfTitle: string; children?: ReactNode }) {
  return (
    <div className="no-print mb-4 flex flex-wrap items-center gap-2">
      <div className="flex items-center">
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10" onClick={() => r.setMonth(shiftMonth(r.month, -1))} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <span className="min-w-36 text-center font-bold">{r.label}</span>
        <button className="rounded-lg p-2 text-ink-300 hover:bg-white/10 disabled:opacity-30" onClick={() => r.setMonth(shiftMonth(r.month, 1))} disabled={r.month >= monthStart(r.today)} aria-label="Next month"><ChevronRight size={18} /></button>
      </div>
      {children}
      <div className="ml-auto flex gap-2">
        {onCsv && <button className="btn-ghost" onClick={onCsv}><Download size={16} /> CSV</button>}
        <button className="btn-ghost" onClick={() => printAs(pdfTitle)} title="Opens the print dialog: choose “Save as PDF” to download"><Printer size={16} /> Print / PDF</button>
      </div>
    </div>
  )
}

/** Small "label: value" tile used in both reports. */
export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card p-3">
      <div className="print-muted text-[11px] font-semibold tracking-wide text-ink-400 uppercase">{label}</div>
      <div className="mt-1 text-xl font-extrabold">{value}</div>
      {sub && <div className="print-muted mt-0.5 text-xs text-ink-400">{sub}</div>}
    </div>
  )
}

export function MissingSql() {
  return (
    <div className="card border-amber-400/20 bg-amber-400/5 p-4 text-sm text-amber-200">
      Reports need one database update: run <code>supabase/migrations/20261217000000_reports.sql</code> in the Supabase SQL editor, then reload.
    </div>
  )
}
