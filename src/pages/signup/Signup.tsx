import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Check, UserPlus, X } from 'lucide-react'
import { TRACKS, type TrackId } from '../../content'
import { Brand } from '../../components/Layout'
import { ThemeToggle } from '../../components/ThemeControls'
import { Busy } from '../../components/Busy'
import { Err, Form, FormError } from '../../components/Form'
import { Empty, PageLoader } from '../../components/ui'
import { batchLabel } from '../../lib/perms'
import { errorMessage } from '../../lib/supabase'
import { useTitle } from '../../lib/useTitle'
import { createAccount, passwordRules, useSignupStatus } from '../../lib/signup'
import type { Batch } from '../../lib/types'
import { SignupUsername } from './SignupUsername'

/** Item 22: a student makes their own account (only while the super admin has sign-up on). */
export default function Signup() {
  useTitle('Create account')
  const status = useSignupStatus()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [email, setEmail] = useState('')
  const [track, setTrack] = useState<TrackId | ''>('')
  const [batch, setBatch] = useState<Batch | ''>('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const inFlight = useRef(false)

  const s = status.data
  if (status.isLoading) return <PageLoader />
  const rules = passwordRules(pw)
  const tracks = TRACKS.filter((t) => s?.tracks?.includes(t.id))
  const batches = s?.batches ?? []
  const needCode = !!s?.code_required

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (inFlight.current) return
    if (!rules.every((r) => r.ok)) return setFailed('Your password does not meet all the rules yet.')
    if (pw !== pw2) return setFailed('The two passwords are not the same.')
    if (!track || !batch) return setFailed('Pick your field and your batch.')
    inFlight.current = true; setBusy(true); setFailed('')
    try {
      const signedIn = await createAccount({ code: code.trim(), full_name: name.trim(), username, password: pw, email, track, batch })
      if (!signedIn) { toast.success('Account created. Sign in with your username.'); navigate('/', { replace: true }) }
      else navigate('/app', { replace: true })
    } catch (err) {
      setFailed(errorMessage(err)) // everything typed stays
    } finally {
      inFlight.current = false; setBusy(false)
    }
  }

  return (
    <div className="relative grid min-h-full place-items-center p-4 sm:p-6">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="card w-full max-w-lg p-5 sm:p-7">
        <div className="mb-5"><Brand /></div>
        {!s?.open ? (
          <Empty icon="paused" title="Sign-up is closed" text="New accounts can only be made by your trainer right now. Ask them, or try again later.">
            <Link to="/" className="btn-ghost"><ArrowLeft size={16} /> Back to sign in</Link>
          </Empty>
        ) : (
          <Form onSubmit={submit} className="flex flex-col gap-4">
            <div>
              <h1 className="text-2xl font-semibold sm:text-3xl">Create your account</h1>
              <p className="mt-1 text-sm text-ink-300">For students of the incubation center.{needCode ? ' Your trainer gives you the join code in class.' : ''}</p>
            </div>
            {needCode && (
              <div>
                <label className="label" htmlFor="su-code">Join code</label>
                <input id="su-code" className="input font-mono tracking-widest uppercase" required minLength={4} maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))} />
                <Err for="su-code" />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="su-name">Full name</label>
                <input id="su-name" className="input" required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                <Err for="su-name" />
              </div>
              <SignupUsername value={username} onChange={setUsername} name={name} code={code.trim()} ready={!needCode || code.trim().length >= 4} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="su-pw">Password</label>
                <input id="su-pw" type="password" className="input" required minLength={8} maxLength={72} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-describedby="su-rules" />
                <Err for="su-pw" />
              </div>
              <div>
                <label className="label" htmlFor="su-pw2">Confirm password</label>
                <input id="su-pw2" type="password" className="input" required autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
                <Err for="su-pw2" />
                {pw2 && pw !== pw2 && <p className="mt-1 text-xs text-rose-300">Not the same as the password.</p>}
              </div>
            </div>
            <ul id="su-rules" className="grid grid-cols-2 gap-1 text-xs" aria-label="Password rules">
              {rules.map((r) => (
                <li key={r.text} className={`flex items-center gap-1 ${r.ok ? 'text-emerald-300' : 'text-ink-400'}`}>
                  {r.ok ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}{r.text}<span className="sr-only">{r.ok ? ' (done)' : ' (missing)'}</span>
                </li>
              ))}
            </ul>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="su-track">Field</label>
                <select id="su-track" className="input" required value={track} onChange={(e) => setTrack(e.target.value as TrackId)}>
                  <option value="">Choose…</option>
                  {tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
                <Err for="su-track" />
              </div>
              <div>
                <label className="label" htmlFor="su-batch">Batch</label>
                <select id="su-batch" className="input" required value={batch} onChange={(e) => setBatch(e.target.value as Batch)}>
                  <option value="">Choose…</option>
                  {batches.map((b) => <option key={b} value={b}>{batchLabel(b)}</option>)}
                </select>
                <Err for="su-batch" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="su-email">Email <span className="font-normal text-ink-400">(optional)</span></label>
              <input id="su-email" type="email" className="input" maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Err for="su-email" />
              <p className="mt-1 text-xs text-ink-400">Not needed. With an email you can also sign in with it. We never send emails.</p>
            </div>
            <FormError text={failed} />
            <button className="btn-primary w-full" disabled={busy}><Busy busy={busy} text="Creating account…" icon={<UserPlus size={16} />}>Create account</Busy></button>
            <p className="text-center text-sm text-ink-300">Already have an account? <Link to="/" className="font-semibold text-violet-300 underline-offset-2 hover:underline">Sign in</Link></p>
          </Form>
        )}
      </div>
    </div>
  )
}
