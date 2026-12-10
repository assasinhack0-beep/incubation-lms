import { useEffect, useState } from 'react'
import { m } from 'motion/react'
import { LogIn } from 'lucide-react'
import { supabase, errorMessage } from '../lib/supabase'
import { TRACKS } from '../content'
import { Brand } from '../components/Layout'
import { FieldError, Spinner } from '../components/ui'
import { SESSION_ENDED } from '../auth/AuthProvider'
import { TRACK_ICON } from '../components/trackIcon'
import { ThemeToggle } from '../components/ThemeControls'
import { useTitle } from '../lib/useTitle'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Login() {
  useTitle('Sign in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Read after hydration so the build's prerendered page still matches the first render.
  const [ended, setEnded] = useState(false)
  useEffect(() => setEnded(sessionStorage.getItem(SESSION_ENDED) === '1'), [])
  const [touched, setTouched] = useState({ email: false, password: false })
  const emailProblem = !email.trim() ? 'Enter your email.' : !EMAIL.test(email.trim()) ? 'This does not look like an email address.' : ''
  const passwordProblem = password ? '' : 'Enter your password.'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTouched({ email: true, password: true })
    if (emailProblem || passwordProblem) return
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    setBusy(false)
    if (error) setError(errorMessage(error))
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="ajrak relative hidden overflow-hidden bg-[#23336B] text-paper lg:block" style={{ '--pattern': '#F7F3EC', '--pattern-opacity': 0.08 } as React.CSSProperties}>
        <div className="relative flex h-full flex-col justify-between p-12">
          <Brand onDark />
          <div>
            <h1 className="max-w-md text-5xl leading-[1.08] font-semibold tracking-tight">
              Skills to job, <em className="font-normal text-[#F2C0B8]">one level at a time.</em>
            </h1>
            <p className="mt-5 max-w-md text-[#D9DDEC]">Roadmaps rebuilt for the AI era, with real projects, a personal brand, job hunting and a daily outreach engine.</p>
            <div className="mt-8 grid max-w-lg grid-cols-2 gap-3">
              {TRACKS.map((t) => {
                const Icon = TRACK_ICON[t.id]
                return (
                  <div
                    key={t.id}
                    className="flex items-center gap-2.5 rounded-lg border border-[#F7F3EC]/15 bg-[#1B2A5A] p-3 text-sm font-medium"
                  >
                    <Icon size={16} className="shrink-0 text-[#F2C0B8]" /> {t.title}
                  </div>
                )
              })}
            </div>
          </div>
          <p className="font-mono text-xs text-[#B9C1DC]">For students and trainers of the incubation center.</p>
        </div>
      </div>

      <div className="relative grid place-items-center p-6">
        <ThemeToggle className="absolute top-4 right-4" />
        <form
          noValidate
          onSubmit={submit}
          className="card w-full max-w-sm p-7"
        >
          <div className="mb-6 lg:hidden"><Brand /></div>
          <h2 className="text-3xl font-semibold">Welcome back</h2>
          <p className="mt-1 text-sm text-ink-300">Sign in with the account your trainer created.</p>
          {ended && <p className="mt-4 rounded-lg border border-white/[0.12] bg-ink-800 px-3 py-2 text-sm text-ink-200" role="status">Your session ended. Sign in again to continue where you left off.</p>}
          <label className="label mt-6" htmlFor="email">Email</label>
          <input id="email" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: true }))} aria-invalid={touched.email && !!emailProblem} aria-describedby="email-err" />
          <FieldError id="email-err" text={touched.email ? emailProblem : ''} />
          <label className="label mt-4" htmlFor="password">Password</label>
          <input id="password" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, password: true }))} aria-invalid={touched.password && !!passwordProblem} aria-describedby="password-err" />
          <FieldError id="password-err" text={touched.password ? passwordProblem : ''} />
          {error && (
            <m.p initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300" role="alert">
              {error}
            </m.p>
          )}
          <button className="btn-primary mt-6 w-full" disabled={busy}>{busy ? <Spinner /> : <LogIn size={16} />} Sign in</button>
          <p className="mt-4 text-center text-xs text-ink-400">Forgot your password? Ask your trainer to reset it.</p>
        </form>
      </div>
    </div>
  )
}
