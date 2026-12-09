import type { LeaveStatus } from '../../lib/types'
import { cx } from '../ui'

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export const leaveDays = (from: string, to: string) => (from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`)

const STYLE: Record<LeaveStatus, string> = {
  pending: 'bg-amber-400/15 text-amber-200',
  approved: 'bg-emerald-500/15 text-emerald-200',
  rejected: 'bg-rose-500/15 text-rose-200',
  cancelled: 'bg-white/5 text-ink-400',
}
const LABEL: Record<LeaveStatus, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Not approved', cancelled: 'Cancelled' }

export function LeaveStatusChip({ status }: { status: LeaveStatus }) {
  return <span className={cx('chip shrink-0', STYLE[status])}>{LABEL[status]}</span>
}
