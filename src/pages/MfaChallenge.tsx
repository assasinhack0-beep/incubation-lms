import { useState } from 'react'
import { LogOut, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase, errorMessage } from '../lib/supabase'
import { Brand } from '../components/Layout'

import { useTitle } from '../lib/useTitle'
import { HumanError } from '../lib/errors'
import { Busy } from '../components/Busy'

/** Second step of the login for people who turned on two-step login (authenticator app). */
export function MfaChallenge() {
  useTitle('Two-step check')
  const { signOut, refreshMfa } = useAuth()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const { data, error: le } = await supabase.auth.mfa.listFactors()
      if (le) throw le
      const factor = data.totp.find((f) => f.status === 'verified')
      if (!factor) throw new HumanError('No authenticator found for this account.')
      const { error: ve } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.replace(/\s/g, '') })
      if (ve) throw ve
      await refreshMfa()
    } catch (err) {
      setError(/invalid|expired/i.test(errorMessage(err)) ? 'That code did not work. Check the time on your phone and try the newest code.' : errorMessage(err))
    }
    setBusy(false)
  }

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="w-full max-w-sm">
        <Brand />
        <form onSubmit={submit} className="card mt-8 p-6">
          <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300"><ShieldCheck size={24} /></div>
          <h1 className="text-xl font-extrabold">Two-step login</h1>
          <p className="mt-1 text-sm text-ink-300">Open your authenticator app and enter the 6-digit code for Incubation LMS.</p>
          <label className="label mt-5" htmlFor="mfa-code">Code</label>
          <input id="mfa-code" className="input text-center font-mono text-2xl tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code"
            maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))} autoFocus required />
          {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
          <button className="btn-primary mt-5 w-full" disabled={busy || code.replace(/\s/g, '').length !== 6}><Busy busy={busy} text="Verifying…" icon={<ShieldCheck size={16} />}>Verify</Busy></button>
        </form>
        <button className="mx-auto mt-5 flex items-center gap-2 text-sm text-ink-400 hover:text-white" onClick={signOut}><LogOut size={15} /> Sign out</button>
      </div>
    </div>
  )
}
