import { Link } from 'react-router-dom'
import { Home, SearchX } from 'lucide-react'
import { useTitle } from '../lib/useTitle'

/** Friendly 404 for links that lead nowhere (an old bookmark, a typo, a removed page). */
export default function NotFound({ home }: { home: string }) {
  useTitle('Page not found')
  return (
    <div className="grid place-items-center py-10">
      <div className="card flex max-w-md flex-col items-center gap-3 px-6 py-10 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/[0.12] bg-ink-800 text-violet-200"><SearchX size={24} /></div>
        <p className="font-mono text-xs tracking-wide text-ink-400 uppercase">Error 404</p>
        <h1 className="text-xl font-semibold">This page doesn't exist</h1>
        <p className="max-w-sm text-sm text-ink-300">The link may be old or mistyped, or the page was moved. Everything you need is on your home page.</p>
        <Link to={home} className="btn-primary mt-2"><Home size={16} /> Go home</Link>
      </div>
    </div>
  )
}
