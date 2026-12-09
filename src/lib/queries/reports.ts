import { useQuery } from '@tanstack/react-query'
import { supabase } from '../supabase'
import type { ReportSummaryRow, StudentReport } from '../types'

/** Set when the reports SQL has not been run yet, so the page can say what to do. */
export const REPORTS_MISSING = 'reports-sql-missing'

const missing = (code?: string) => code === 'PGRST202' || code === '42883'

/** Period numbers for every student the trainer looks after (≈50 bytes a student). */
export function useReportSummary(from: string, to: string) {
  return useQuery({
    queryKey: ['report', 'summary', from, to],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('report_summary', { p_from: from, p_to: to })
      if (missing(error?.code)) throw new Error(REPORTS_MISSING)
      if (error) throw error
      return data as ReportSummaryRow[]
    },
  })
}

export function useStudentReport(id: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['report', 'student', id, from, to],
    enabled: !!id,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('report_student', { p_student: id, p_from: from, p_to: to })
      if (missing(error?.code)) throw new Error(REPORTS_MISSING)
      if (error) throw error
      return data as StudentReport
    },
  })
}
