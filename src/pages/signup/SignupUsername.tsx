import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { useDebounced } from '../../components/ui'
import { Err } from '../../components/Form'
import { USERNAME_RE } from '../../lib/login'
import { useSignupUsername } from '../../lib/signup'

const RULE = 'Use 3 to 30 characters: lowercase letters, digits, dot and underscore, not starting or ending with a dot.'

/** Username on the sign-up form: suggested from the name until edited, live "available / taken" check (same rules as item 19). */
export function SignupUsername({ value, onChange, name, code, ready }: {
  value: string; onChange: (v: string) => void; name: string; code: string; ready: boolean
}) {
  const [edited, setEdited] = useState(false)
  const dv = useDebounced(value, 350)
  const dn = useDebounced(edited ? '' : name.trim(), 400)
  const q = useSignupUsername(code, dv, dn, ready)
  const suggestion = q.data?.suggestion

  useEffect(() => { if (!edited && suggestion && !q.isPlaceholderData) onChange(suggestion) }, [edited, suggestion, q.isPlaceholderData, onChange])

  const shapeOk = USERNAME_RE.test(value) && !value.includes('..')
  const settled = dv === value && !q.isPlaceholderData && !q.isFetching && !!q.data
  const status = !value || !shapeOk || !ready ? null
    : q.isError ? null
    : !settled ? { tone: 'text-ink-400', text: 'Checking…', icon: null }
    : q.data!.available ? { tone: 'text-emerald-300', text: 'Available', icon: <Check size={14} /> }
    : { tone: 'text-rose-300', text: 'Taken. Try another one.', icon: <X size={14} /> }

  return (
    <div>
      <label className="label" htmlFor="su-username">Username</label>
      <input id="su-username" className="input font-mono" required autoComplete="username" autoCapitalize="none" spellCheck={false}
        minLength={3} maxLength={30} pattern="[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]" title={RULE}
        value={value} onChange={(e) => { setEdited(true); onChange(e.target.value.toLowerCase().replace(/\s+/g, '')) }} />
      <Err for="su-username" />
      {status && <p className={`mt-1 flex items-center gap-1 text-xs ${status.tone}`} data-testid="username-status" aria-live="polite">{status.icon}{status.text}</p>}
      {!status && <p className="mt-1 text-xs text-ink-400">You sign in with this. Lowercase letters, digits, dot and underscore.</p>}
    </div>
  )
}
