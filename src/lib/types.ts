import type { TrackId } from '../content'

export type Role = 'super_admin' | 'admin' | 'student'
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
  notify_off?: string[]
  permissions?: string[]
  /** Trainers: the batches they look after (super admin: all). */
  batches?: Batch[] | null
  /** Bumped on every photo change; null = no photo. */
  avatar_version?: number | null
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
  profiles: { full_name: string; track_id: TrackId | null; batch: Batch | null; avatar_version?: number | null } | null
}

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'leave'

export interface AttendanceRow {
  student_id: string
  day: string
  status: AttendanceStatus
  source: 'gps' | 'manual'
  marked_at: string
  distance_m: number | null
  accuracy_m: number | null
  note: string | null
}

/** What every member may know about the setup (no coordinates). */
export interface AppConfig {
  att_configured: boolean
  att_place: string | null
  att_radius_m: number
  att_start: string | null
  att_end: string | null
  att_late_after: string | null
  att_days: number[]
  att_since: string | null
  vapid_public_key: string | null
  today: string
}

export interface AppSettings {
  att_place: string | null
  att_lat: number | null
  att_lng: number | null
  att_radius_m: number
  att_start: string | null
  att_end: string | null
  att_late_after: string | null
  att_days: number[]
  att_since: string | null
  vapid_public_key: string | null
  push_subject: string | null
  /** AI review (Groq); missing until the AI migration runs. */
  ai_enabled?: boolean
  ai_model?: string
  ai_threshold?: number
  catalog_hash?: string | null
}

export type AiMode = 'auto' | 'assist' | 'manual'

export interface AiReview {
  id: number
  student_id: string
  task_id: string
  proof: string
  mode: 'auto' | 'assist'
  status: 'queued' | 'running' | 'done' | 'failed' | 'skipped'
  decision: 'approve' | 'changes' | null
  confidence: number | null
  feedback: string | null
  reasoning: string | null
  flags: string[]
  applied: 'auto' | 'trainer' | 'overridden' | null
  error: string | null
  created_at: string
}

export interface Announcement {
  id: string
  created_by: string | null
  title: string
  body: string
  audience: 'all' | 'batch' | 'track'
  audience_value: string | null
  created_at: string
}

export interface PushStatus {
  devices: number
  people: number
  sent_24h: number
  waiting: number
  last_error: string | null
  cron: boolean
}

export interface AuditRow {
  id: number
  at: string
  actor_name: string | null
  action: string
  target_name: string | null
  details: Record<string, unknown> | null
}

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

export interface LeaveRequest {
  id: number
  student_id: string
  day_from: string
  day_to: string
  reason: string
  status: LeaveStatus
  decided_at: string | null
  decision_note: string | null
  created_at: string
}

export interface LateComer {
  student_id: string
  full_name: string
  batch: string | null
  lates: number
}
