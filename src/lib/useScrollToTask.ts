import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** On /level/x#task-<id>: scroll the task into view and flash it, so "Continue" lands on the exact task. */
export function useScrollToTask(ready: boolean) {
  const { hash } = useLocation()
  useEffect(() => {
    if (!ready || !hash.startsWith('#task-')) return
    const t = window.setTimeout(() => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)))
      if (!el) return
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      el.classList.add('task-flash')
      window.setTimeout(() => el.classList.remove('task-flash'), 2200)
    }, 350)
    return () => window.clearTimeout(t)
  }, [ready, hash])
}
