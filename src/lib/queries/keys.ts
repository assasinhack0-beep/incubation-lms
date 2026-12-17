import type { TrackId } from '../../content'

/**
 * Data-access layer. Rules that keep egress tiny:
 *  - select only the columns the UI uses
 *  - long staleTime + no refetch on window focus (set in main.tsx)
 *  - mutations patch the cache instead of refetching lists
 *  - no realtime subscriptions
 */

export const PROGRESS_COLS = 'task_id,level_id,status,proof,feedback,reviewed_at,updated_at'
/** With `source` ('placement' = set by a trainer's "Set current level"); falls back without it before that SQL. */
export const PROGRESS_FULL_COLS = `${PROGRESS_COLS},source`
/** + the student's "What did you build?" note (item 26); falls back to PROGRESS_FULL_COLS before that SQL. */
export const PROGRESS_NOTE_COLS = `${PROGRESS_FULL_COLS},proof_note`
export const PROFILE_COLS = 'id,email,full_name,role,track_id,batch,is_active,created_at,last_seen_at,notify_off,permissions,batches,avatar_version,username,signup'
export const ATT_COLS = 'student_id,day,status,source,marked_at,distance_m,accuracy_m,note'
/** For summaries (% present): about a third of the bytes. */
export const ATT_LITE_COLS = 'student_id,day,status,source'
/** Time-out columns (item 25); left out again if the time-out SQL has not been run yet. */
export const ATT_OUT_COLS = 'left_at,out_source,left_early,out_distance_m,out_note'

export const qk = {
  profile: (id: string) => ['profile', id] as const,
  progress: (id: string) => ['progress', id] as const,
  outreach: (id: string) => ['outreach', id] as const,
  overview: ['admin', 'overview'] as const,
  queue: ['admin', 'queue'] as const,
  track: (id: TrackId) => ['track', id] as const,
  config: ['config'] as const,
  attendance: (scope: string, from: string, to: string, lite = false) => ['attendance', scope, from, to, lite ? 'lite' : 'full'] as const,
  announcements: ['announcements'] as const,
  settings: ['admin', 'settings'] as const,
  pushStatus: ['admin', 'push'] as const,
}
