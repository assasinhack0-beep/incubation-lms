import { useAuth } from '../auth/AuthProvider'
import type { Batch, Profile } from './types'

export const BATCHES: Batch[] = ['boys', 'girls']
export const batchLabel = (b: Batch) => (b === 'boys' ? 'Boys' : 'Girls')

/** Batches a staff member looks after. Super admin: all. Enforced in the database too. */
export function scopeOf(p?: Pick<Profile, 'role' | 'batches'> | null): Batch[] {
  if (!p || p.role === 'super_admin' || !p.batches?.length) return BATCHES
  return BATCHES.filter((b) => p.batches!.includes(b))
}

/** What a regular admin (trainer) can be allowed to do. Enforced in the database too. */
export const PERMISSIONS = [
  ['students.create', 'Add students'],
  ['students.edit', 'Edit students (name, field, batch, pause)'],
  ['students.delete', 'Delete students'],
  ['passwords.reset', 'Reset student passwords'],
  ['review', 'Review work (approve / request changes)'],
  ['attendance', 'Manage attendance (mark, override)'],
  ['announcements', 'Send announcements'],
  ['settings', 'App settings (attendance location, push setup)'],
  ['progress.adjust', 'Set a student’s current level (placement)'],
  ['certificates', 'Certificates (issue, re-issue, revoke)'],
] as const

export type Perm = (typeof PERMISSIONS)[number][0]
export const ALL_PERMS = PERMISSIONS.map(([p]) => p) as Perm[]

export const isStaff = (p?: Pick<Profile, 'role'> | null) => p?.role === 'admin' || p?.role === 'super_admin'
export const isSuper = (p?: Pick<Profile, 'role'> | null) => p?.role === 'super_admin'

export function can(p: Pick<Profile, 'role' | 'permissions' | 'is_active'> | null | undefined, perm: Perm) {
  if (!p?.is_active) return false
  if (p.role === 'super_admin') return true
  // Before the super-admin SQL runs, trainers have no permissions column: keep the old behaviour.
  if (p.role === 'admin') return p.permissions === undefined || p.permissions.includes(perm)
  return false
}

export const roleLabel = (r: Profile['role']) => (r === 'super_admin' ? 'Super admin' : r === 'admin' ? 'Trainer' : 'Student')

/** Permission checks for the signed-in person. */
export function useCan() {
  const { profile } = useAuth()
  return {
    can: (perm: Perm) => can(profile, perm),
    isSuper: isSuper(profile),
    isStaff: isStaff(profile),
    /** Batches I look after; one entry means a single-batch trainer. */
    batches: scopeOf(profile),
  }
}
