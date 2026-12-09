import { useState } from 'react'
import { motion } from 'motion/react'
import { LogIn } from 'lucide-react'
import { supabase, errorMessage } from '../lib/supabase'
import { TRACKS } from '../content'
import { Brand } from '../components/Layout'
import { Spinner } from '../components/ui'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    setBusy(false)
    if (error) setError(errorMessage(error))
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r border-white/[0.06] lg:block">
        <div className="absolute inset-0 bg-gradient-to-br from-violet-600/20 via-transparent to-cyan-500/10" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <Brand />
          <div>
            <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-md text-4xl leading-tight font-extrabold tracking-tight">
              Skills to job, <span className="bg-gradient-to-r from-violet-400 to-cyan-300 bg-clip-text text-transparent">one level at a time.</span>
            </motion.h1>
            <p className="mt-4 max-w-md text-ink-300">Roadmaps rebuilt for the AI era, with real projects, a personal brand, job hunting and a daily outreach engine.</p>
            <div className="mt-8 grid max-w-lg grid-cols-2 gap-3">
              {TRACKS.map((t, i) => (
                <motion.div
                  key={t.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: [0, -4, 0] }}
                  transition={{ opacity: { delay: 0.1 + i * 0.06 }, y: { delay: i * 0.3, duration: 4, repeat: Infinity, ease: 'easeInOut' } }}
                  className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] p-3 text-sm font-semibold"
                  style={{ background: `linear-gradient(135deg, ${t.from}22, ${t.to}11)` }}
                >
                  <span className="text-lg">{t.emoji}</span> {t.title}
                </motion.div>
              ))}
            </div>
          </div>
          <p className="text-xs text-ink-500">For students and trainers of the incubation center.</p>
        </div>
      </div>

      <div className="grid place-items-center p-6">
        <motion.form
          onSubmit={submit}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="card w-full max-w-sm p-7"
        >
          <div className="mb-6 lg:hidden"><Brand /></div>
          <h2 className="text-2xl font-extrabold">Welcome back</h2>
          <p className="mt-1 text-sm text-ink-300">Sign in with the account your trainer created.</p>
          <label className="label mt-6" htmlFor="email">Email</label>
          <input id="email" type="email" className="input" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="label mt-4" htmlFor="password">Password</label>
          <input id="password" type="password" className="input" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && (
            <motion.p initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: [0, -6, 6, -3, 0] }} className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300" role="alert">
              {error}
            </motion.p>
          )}
          <button className="btn-primary mt-6 w-full" disabled={busy}>{busy ? <Spinner /> : <LogIn size={16} />} Sign in</button>
          <p className="mt-4 text-center text-xs text-ink-400">Forgot your password? Ask your trainer to reset it.</p>
        </motion.form>
      </div>
    </div>
  )
}
