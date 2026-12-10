import { useEffect } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useReviewQueue } from './queries'

const APP = 'Incubation LMS'

/** "Page - First name | Incubation LMS"; staff see "(N) " first while reviews wait.
 *  Reads the review queue only from the cache the sidebar badge already filled: no extra requests. */
export function useTitle(page: string | null | undefined) {
  const { profile } = useAuth()
  const queue = useReviewQueue(false)
  const n = profile && profile.role !== 'student' ? (queue.data?.length ?? 0) : 0
  const first = profile?.full_name?.trim().split(/\s+/)[0]
  useEffect(() => {
    if (page == null) return
    document.title = `${n > 0 ? `(${n}) ` : ''}${page}${first ? ` - ${first}` : ''} | ${APP}`
  }, [page, n, first])
}

/** "Level 2: HTML" from "HTML: Structure of the Web". */
export const levelTitle = (l: { number: number; title: string }) => `Level ${l.number}: ${l.title.split(':')[0].trim()}`
