import { useCan } from '../../../lib/perms'
import type { Profile } from '../../../lib/types'

/** What the signed-in person may do to `u` (mirrors the database checks). */
export function useUserPolicy() {
  const { can, isSuper } = useCan()
  return (u: Pick<Profile, 'role' | 'id'>, meId?: string) => {
    const student = u.role === 'student'
    return {
      edit: student ? can('students.edit') : isSuper,
      reset: student ? can('passwords.reset') : isSuper,
      remove: u.id !== meId && (student ? can('students.delete') : isSuper),
      permissions: isSuper && u.role === 'admin',
    }
  }
}
