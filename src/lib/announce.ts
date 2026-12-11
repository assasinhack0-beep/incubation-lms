import { TRACKS, TRACK_BY_ID, type TrackId } from '../content'
import type { AnnAudience, Announcement, Batch, OverviewRow } from './types'

/** One choice in the "Send to" list. `value` is "audience" or "audience:value". */
export interface AudienceOption { value: string; label: string; group: 'Students' | 'Trainers' | 'Everyone' | 'One person' }

/**
 * What this sender may pick. The database enforces the same rules:
 * super admin anything; a trainer students in their batches (all / fields only with both batches),
 * one student in scope, or a super admin. Only the super admin addresses trainers.
 */
export function audienceOptions(isSuper: boolean, batches: Batch[]): AudienceOption[] {
  const full = batches.length > 1
  const o: AudienceOption[] = []
  if (full) o.push({ value: 'all', label: 'All students', group: 'Students' })
  for (const b of batches) o.push({ value: `batch:${b}`, label: `${cap(b)} batch`, group: 'Students' })
  if (full) for (const t of TRACKS) o.push({ value: `track:${t.id}`, label: t.title, group: 'Students' })
  if (isSuper) {
    o.push({ value: 'staff', label: 'All trainers', group: 'Trainers' })
    o.push({ value: 'staff_batch:boys', label: 'Trainers of Boys batch', group: 'Trainers' })
    o.push({ value: 'staff_batch:girls', label: 'Trainers of Girls batch', group: 'Trainers' })
    o.push({ value: 'everyone', label: 'Everyone (students + trainers)', group: 'Everyone' })
  }
  o.push({ value: 'person', label: 'A specific person', group: 'One person' })
  return o
}

export function parseTarget(target: string, personId: string | null): [AnnAudience, string | null] {
  if (target === 'person') return ['person', personId]
  const [a, v] = target.split(':')
  return [a as AnnAudience, v ?? null]
}

/** Mirrors public._ann_for: is this person a recipient? */
export function isRecipient(p: Pick<OverviewRow, 'id' | 'role' | 'batch' | 'track_id' | 'batches'>, a: AnnAudience, v: string | null) {
  switch (a) {
    case 'all': return p.role === 'student'
    case 'batch': return p.role === 'student' && p.batch === v
    case 'track': return p.role === 'student' && p.track_id === v
    case 'staff': return p.role === 'admin'
    case 'staff_batch': return p.role === 'admin' && !!v && (p.batches ?? []).includes(v as Batch)
    case 'everyone': return true
    case 'person': return p.id === v
  }
}

/** People a sender may pick for "A specific person" (from the overview they already have). */
export function reachablePeople(rows: OverviewRow[], isSuper: boolean, meId: string) {
  return rows
    .filter((p) => p.is_active && p.id !== meId && (isSuper || p.role === 'student' || p.role === 'super_admin'))
    .sort((a, b) => a.full_name.localeCompare(b.full_name))
}

/** Label for the Sent list: the database's own label, or one worked out for older rows. */
export function audienceText(a: Pick<Announcement, 'audience' | 'audience_value' | 'audience_label'>) {
  if (a.audience_label) return a.audience_label
  if (a.audience === 'all') return 'All students'
  if (a.audience === 'batch') return `${cap(a.audience_value ?? '')} batch`
  if (a.audience === 'track') return TRACK_BY_ID[a.audience_value as TrackId]?.title ?? 'One field'
  if (a.audience === 'staff') return 'All trainers'
  if (a.audience === 'staff_batch') return `Trainers: ${cap(a.audience_value ?? '')}`
  if (a.audience === 'everyone') return 'Everyone'
  return 'One person'
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
