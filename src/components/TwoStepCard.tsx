import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ShieldCheck, ShieldOff } from 'lucide-react'
import { supabase, errorMessage } from '../lib/supabase'
import { Busy } from './Busy'

interface Enroll { id: string; qr: string; secret: string }

/** Settings card: turn two-step login (TOTP authenticator app) on or off. Recommended for trainers. */
export function TwoStepCard() {
  const [on, setOn] = useState<string | null | undefined>(undefined) // verified factor id
  const [enroll, setEnroll] = useState<Enroll | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const { data } = await supabase.auth.mfa.listFactors()
    setOn(data?.totp.find((f) => f.status === 'verified')?.id ?? null)
  }
  useEffect(() => { load() }, [])

  const start = async () => {
    setBusy(true)
    try {
      // Clear half-finished setups first, then start a new one.
      const { data: all } = await supabase.auth.mfa.listFactors()
      for (const f of all?.all ?? []) if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id })
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${Date.now()}` })
      if (error) throw error
      setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
    } catch (e) { toast.error(errorMessage(e)) }
    setBusy(false)
  }

  const verify = async () => {
    if (!enroll) return
    setBusy(true)
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: code.trim() })
    setBusy(false)
    if (error) return toast.error('That code did not work. Try the newest code from the app.')
    toast.success('Two-step login is on'); setEnroll(null); setCode(''); load()
  }

  const turnOff = async () => {
    if (!on || !confirm('Turn off two-step login? Your account will be protected by the password only.')) return
    setBusy(true)
    const { error } = await supabase.auth.mfa.unenroll({ factorId: on })
    setBusy(false)
    if (error) return toast.error(errorMessage(error))
    await supabase.auth.refreshSession()
    toast.success('Two-step login is off'); load()
  }

  return (
    <div className="card mt-5 p-5">
      <div className="mb-2 flex items-center gap-2 font-bold"><ShieldCheck size={18} /> Two-step login</div>
      {on === undefined ? <div className="h-10 skeleton rounded-xl" /> : on ? (
        <>
          <p className="text-sm text-emerald-300">On. After your password, the app asks for a code from your authenticator app.</p>
          <button className="btn-ghost mt-4" onClick={turnOff} disabled={busy}><Busy busy={busy} text="Turning off…" icon={<ShieldOff size={16} />}>Turn off</Busy></button>
        </>
      ) : enroll ? (
        <>
          <p className="text-sm text-ink-300">1. Scan this with Google Authenticator, Microsoft Authenticator or 1Password. 2. Enter the 6-digit code it shows.</p>
          <img src={enroll.qr} alt="QR code for your authenticator app" className="mx-auto mt-4 h-44 w-44 rounded-xl bg-white p-2" />
          <p className="mt-2 text-center text-xs text-ink-400">Can't scan? Enter this key: <code className="break-all text-ink-200">{enroll.secret}</code></p>
          <div className="mt-4 flex gap-2">
            <input className="input text-center font-mono tracking-widest" inputMode="numeric" maxLength={6} placeholder="123456" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Code from the app" />
            <button className="btn-primary" onClick={verify} disabled={busy || code.length !== 6}><Busy busy={busy} text="Checking…">Turn on</Busy></button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-300">Recommended for trainers: even if someone learns your password, they cannot get in without your phone.</p>
          <button className="btn-primary mt-4" onClick={start} disabled={busy}><Busy busy={busy} text="Setting up…" icon={<ShieldCheck size={16} />}>Set up</Busy></button>
        </>
      )}
    </div>
  )
}
