import type { TrackId } from '../content'

export type Role = 'admin' | 'student'
export type Batch = 'boys' | 'girls'
export type ProgressStatus = 'done' | 'submitted' | 'approved' | 'changes_requested'

export interface Profile {
  id: string
  email: string
  full_name: string
  role: Role
  track_id: TrackId | null
  batch: Batch | null
  is_active: boolean
  created_at: string
  last_seen_at: string | null
}

export interface ProgressRow {
  task_id: string
  level_id: string
  status: ProgressStatus
  proof: string | null
  feedback: string | null
  reviewed_at: string | null
  updated_at: string
}

export interface OutreachLog {
  student_id: string
  day: string
  linkedin_requests: number
  linkedin_dms: number
  social_dms: number
  emails: number
  followups: number
  proposals: number
  replies: number
  calls: number
  clients: number
  notes: string | null
}

export interface OverviewRow extends Profile {
  done_ids: string[]
  pending_count: number
  changes_count: number
  last_activity: string | null
  touches_7d: number
  replies_7d: number
  outreach_days_7d: number
}

export interface QueueRow extends ProgressRow {
  student_id: string
  profiles: { full_name: string; track_id: TrackId | null; batch: Batch | null } | null
}
