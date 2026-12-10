import { startTransition, useEffect, useState, type ReactNode } from 'react'

/** Below-the-fold content rendered just after the first screen, as an interruptible (time-sliced)
 *  transition: the top of the page appears sooner and the phone never freezes on one long task. */
export function Later({ children, minHeight = 600 }: { children: ReactNode; minHeight?: number }) {
  const [show, setShow] = useState(false)
  useEffect(() => { startTransition(() => setShow(true)) }, [])
  return show ? <>{children}</> : <div style={{ minHeight }} aria-busy="true" />
}
