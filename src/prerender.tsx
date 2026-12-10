/* Build step (scripts/prerender.mjs): the sign-in page as static HTML inside index.html, so a
   first-time visitor sees it before any JavaScript has downloaded; main.tsx hydrates it in place. */
import { renderToString } from 'react-dom/server'
import { QueryClient } from '@tanstack/react-query'
import { StaticRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Root } from './Root'

const Router = ({ children }: { children: ReactNode }) => <StaticRouter location="/">{children}</StaticRouter>

export function renderLogin() {
  return renderToString(<Root client={new QueryClient()} Router={Router} />)
}
