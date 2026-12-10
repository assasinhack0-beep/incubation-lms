import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CloudOff, Home, Lock, RefreshCw, SearchX } from 'lucide-react'
import { explain, LoadFailed, onAppError, type ErrorKind } from '../lib/errors'

const TITLE: Partial<Record<ErrorKind, string>> = {
  offline: "You're offline",
  permission: 'No access',
  missing: 'Not found',
  update: 'A new version is ready',
  busy: 'The server is busy',
  session: 'Session ended',
}

const homePath = () => (location.pathname.startsWith('/admin') ? '/admin' : '/app')

export function ErrorScreen({ error, onRetry, crashed }: { error: unknown; onRetry: () => void; crashed?: boolean }) {
  const x = explain(error)
  const Icon = x.kind === 'offline' ? CloudOff : x.kind === 'permission' ? Lock : x.kind === 'missing' ? SearchX : AlertTriangle
  const title = TITLE[x.kind] ?? (crashed ? 'This page hit a problem' : "This page couldn't load")
  const text = x.kind === 'unknown' && crashed ? 'Something broke on our side. We have noted it. Try again, or go back home.'
    : x.kind === 'busy' ? 'It is taking longer than usual. Wait a moment, then try again.' : x.message
  return (
    <div className="grid place-items-center py-10" role="alert">
      <div className="card flex max-w-md flex-col items-center gap-3 px-6 py-10 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/[0.12] bg-ink-800 text-rose-300"><Icon size={24} /></div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="max-w-sm text-sm text-ink-300">{text}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {x.kind === 'update'
            ? <button className="btn-primary" onClick={() => location.reload()}><RefreshCw size={16} /> Reload</button>
            : x.kind !== 'permission' && x.kind !== 'missing' && <button className="btn-primary" onClick={onRetry}><RefreshCw size={16} /> Try again</button>}
          <Link to={homePath()} className="btn-ghost" onClick={onRetry}><Home size={16} /> Go home</Link>
        </div>
      </div>
    </div>
  )
}

/** Retry = clear the boundary and refetch the reads that failed. */
function Fallback({ error, reset }: { error: unknown; reset: () => void }) {
  const qc = useQueryClient()
  const failed = error instanceof LoadFailed
  const retry = () => {
    void qc.resetQueries({ predicate: (q) => q.state.status === 'error' })
    reset()
  }
  return <ErrorScreen error={failed ? error.failure : error} crashed={!failed} onRetry={retry} />
}

/** Route-level error boundary: a crash or failed load shows a friendly screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }
  static getDerivedStateFromError(error: unknown) { return { error } }
  componentDidCatch(error: unknown) {
    if (!(error instanceof LoadFailed)) onAppError(error, 'crash') // failed requests were already handled by the query cache
  }
  render() {
    if (this.state.error) return <Fallback error={this.state.error} reset={() => this.setState({ error: null })} />
    return this.props.children
  }
}
