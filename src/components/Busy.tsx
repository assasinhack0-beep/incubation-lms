import { useEffect, useRef, type ReactNode } from 'react'
import { cx, Spinner } from './ui'

/* Item 21: one way to show that an action is working. Inside a button:
     <button disabled={x.isPending}><Busy busy={x.isPending} text="Saving…" icon={<Save size={16} />}>Save</Busy></button>
   Both labels share one grid cell, so the button keeps its size (no layout shift). The button gets aria-busy and
   screen readers hear the busy text once through a shared polite live region. */
export function Busy({ busy, text, icon, children }: { busy: boolean; text: string; icon?: ReactNode; children?: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    ref.current?.closest('button')?.setAttribute('aria-busy', String(busy))
    if (busy) announce(text)
  }, [busy, text])
  return (
    <span ref={ref} className="inline-grid">
      <span className={cx('col-start-1 row-start-1 inline-flex items-center justify-center gap-2', busy && 'invisible')}>{icon}{children}</span>
      <span className={cx('col-start-1 row-start-1 inline-flex items-center justify-center gap-2', !busy && 'invisible')} data-busy-label>
        <Spinner className="h-4 w-4" />{text}
      </span>
    </span>
  )
}

/** Says something politely to screen readers (one shared live region). */
export function announce(text: string) {
  let el = document.getElementById('live-status')
  if (!el) {
    el = document.createElement('div')
    el.id = 'live-status'
    el.className = 'sr-only'
    el.setAttribute('role', 'status')
    el.setAttribute('aria-live', 'polite')
    document.body.appendChild(el)
  }
  el.textContent = ''
  const node = el
  requestAnimationFrame(() => { node.textContent = text })
}
