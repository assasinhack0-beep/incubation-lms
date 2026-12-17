import type { TrackId } from '../content'

export type Role = 'super_admin' | 'admin' | 'student'
export type Batch = 'boys' | 'girls'
export type ProgressStatus = 'done' | 'submitted' | 'approved' | 'changes_requested'

export interface Profile {
  id: string
  /** Empty for accounts that sign in with the username only. */
  email: string | null
  /** Unique, lowercase; signs in with it (Item 19). */
  username: string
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
  /** Item 22: made the account themselves; 'pending' until a trainer approves it. */
  signup?: 'pending' | 'self' | null
}

export interface ProgressRow {
  task_id: string
  level_id: string
  status: ProgressStatus
  proof: string | null
  feedback: string | null
  reviewed_at: string | null
  updated_at: string
  /** 'placement' when a trainer set the student's level; not earned in the app. */
  source?: 'placement' | null
  /** "What did you build?" (optional, ≤ 400 chars, link tasks). Missing before the item-26 SQL. */
  proof_note?: string | null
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
  /** Time out (check-out); missing before the time-out SQL. out_source 'none' = never timed out (stamped at closing). */
  left_at?: string | null
  out_source?: 'gps' | 'manual' | 'none' | null
  left_early?: boolean
  out_distance_m?: number | null
  out_note?: string | null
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
  /** Students: their own timing (item 16), if a trainer set one; `today` = it applies today. */
  my_timing?: { today: boolean; valid_from: string | null; valid_to: string | null; leave_at: string | null; days: { dow: number; arrive: string; late_after: string; leave: string | null }[] } | null
  /** Per-batch times (since the batch-schedules SQL). Students get only their own; trainers the batches they look after. */
  schedules?: Partial<Record<Batch, BatchSchedule>>
}

export interface BatchSchedule {
  att_days: number[]
  att_start: string | null
  att_end: string | null
  att_late_after: string | null
  remind_1: string | null
  remind_2: string | null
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
  push_url?: string | null
  watch_enabled?: boolean
  watch_time?: string
  watch_idle_days?: number
  watch_absent_days?: number
  watch_lates?: number
  watch_rejections?: number
  ai_enabled?: boolean
  ai_model?: string
  ai_threshold?: number
  ai_full_auto?: boolean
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
  audience: AnnAudience
  audience_value: string | null
  /** Set by the database when sent, e.g. "Trainers: Girls" or the person's name. */
  audience_label: string | null
  created_at: string
}

/** Students: all / batch / track. Trainers (super admin only): staff / staff_batch. Both: everyone. One: person. */
export type AnnAudience = 'all' | 'batch' | 'track' | 'staff' | 'staff_batch' | 'everyone' | 'person'

/** An announcement in my inbox (my_announcements). */
export interface InboxAnnouncement {
  id: string
  title: string
  body: string
  created_at: string
  sender: string | null
  is_read: boolean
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

/** One row of early_leavers: 4+ time-outs before the end time this month. */
export interface EarlyLeaver {
  student_id: string
  full_name: string
  batch: string | null
  early: number
}

/** One row of report_summary: numbers for the chosen period (profile + progress come from the overview). */
export interface ReportSummaryRow {
  id: string
  tasks_done: number
  reviews_ok: number
  reviews_changes: number
  att_present: number
  att_late: number
  att_absent: number
  att_leave: number
  leave_requests: number
  touches: number
  replies: number
  calls: number
  clients: number
  outreach_days: number
  ai_approve: number
  ai_changes: number
  /** Minutes between GPS mark-in and time out, summed (time-out SQL). */
  att_minutes?: number
  early_leaves?: number
  no_time_out?: number
  /** Level of the latest placement, if a trainer ever set this student's level. */
  placed_level?: number | null
}

export interface StudentReport {
  attendance: { present: number; late: number; absent: number; leave: number }
  att_days: { day: string; status: AttendanceStatus; source: 'gps' | 'manual'; note: string | null }[]
  leaves: { day_from: string; day_to: string; reason: string; status: LeaveStatus; note: string | null }[]
  reviews: { task_id: string; status: ProgressStatus; feedback: string | null; reviewed_at: string; by: string | null }[]
  outreach: { days: number; linkedin: number; dms: number; emails: number; followups: number; proposals: number; replies: number; calls: number; clients: number }
  placements?: { level_no: number; level_title: string | null; from_level: number | null; by: string | null; at: string; added: number; removed: number }[]
  /** Present/late days with in, out and minutes (time-out SQL). */
  times?: { day: string; in: string | null; out: string | null; minutes: number | null; early: boolean; no_out: boolean }[]
  ai: { task_id: string; decision: 'approve' | 'changes'; confidence: number | null; feedback: string | null; reasoning: string | null; flags: string[]; applied: 'auto' | 'trainer' | 'overridden' | null; at: string }[]
}

export interface WatchReason { code: 'idle' | 'absent' | 'late' | 'rejected' | 'outreach'; n: number; text: string }
export interface WatchItem { id: string; name: string; batch: Batch | null; score: number; reasons: WatchReason[]; note?: string | null }
export interface WatchReport {
  day: string
  status: 'queued' | 'running' | 'done' | 'plain'
  summary: string | null
  model: string | null
  at: string
  ai: boolean
  items: WatchItem[]
}

/** Item 16: one class weekday of a student's own timing (times as HH:MM). */
export interface TimingDay { dow: number; arrive: string; late_after: string; leave_at: string | null }

/** A student's approved personal timing; overrides the batch timing on its days, within its dates. */
export interface StudentTiming {
  student_id: string
  valid_from: string | null
  valid_to: string | null
  reason: string
  updated_at: string
  days: TimingDay[]
}

/** Item 17: certificate of completion. Printed fields are frozen at issue (re-issue refreshes them). */
export interface CertSigner { name: string | null; title: string; sig: number | null; slot?: 'director' | 'boys' | 'girls' }
export interface Certificate {
  id: string
  student_id: string | null
  full_name: string
  track_id: string
  track_title: string
  started_on: string
  completed_on: string
  stats: { levels: number; tasks: number; xp: number; projects: number }
  signers: { director: CertSigner | null; trainer: CertSigner | null }
  org: { name: string; line: string | null; logo: number | null }
  issued_at: string
  issued_by_name: string | null
  version: number
  reissued_at: string | null
  revoked_at: string | null
  revoke_reason: string | null
}
export interface CertListRow {
  id: string
  full_name: string
  batch: Batch | null
  track_id: string
  is_active: boolean
  avatar_version: number | null
  total: number
  done: number
  levels: number
  levels_done: number
  cert_id: string | null
  issued_at: string | null
}
export interface CertSettings {
  org_name: string
  org_line: string | null
  logo_v: number | null
  director_name: string | null
  director_title: string
  director_sig: number | null
  boys_name: string | null
  boys_title: string
  boys_sig: number | null
  girls_name: string | null
  girls_title: string
  girls_sig: number | null
  auto_issue: boolean
  updated_at?: string
}
export interface CertCheck {
  status: 'valid' | 'revoked' | 'not_found'
  id?: string
  name?: string
  track?: string
  org?: string
  started_on?: string
  completed_on?: string
  issued_on?: string
  revoked_on?: string | null
}
