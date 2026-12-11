import { useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { useUsernameCheck } from '../../../lib/queries'
import { useDebounced } from '../../../components/ui'
import { Err } from '../../../components/Form'
import { USERNAME_RE } from '../../../lib/login'

const RULE = 'Use 3 to 30 characters: lowercase letters, digits, dot and underscore, not starting or ending with a dot.'

/**
 * Item 19: username with a live "available / taken" check. With `fromName`, it follows the
 * suggestion for the typed name (ayesha.khan, then ayesha.khan2 if taken) until edited by hand.
 */
export function UsernameField({ id, value, onChange, name, userId, fromName }: {
  id: string; value: string; onChange: (v: string) => void; name: string; userId?: string; fromName?: boolean
}) {
  const [edited, setEdited] = useState(false)
  const follow = !!fromName && !edited
  const dv = useDebounced(value, 350)
  const dn = useDebounced(follow ? name.trim() : '', 400)
  const q = useUsernameCheck(dv, dn, userId)
  const suggestion = q.data?.suggestion

  useEffect(() => { if (follow && suggestion && !q.isPlaceholderData) onChange(suggestion) }, [follow, suggestion, q.isPlaceholderData, onChange])

  const shapeOk = USERNAME_RE.test(value) && !value.includes('..')
  const settled = dv === value && !q.isPlaceholderData && !q.isFetching && !!q.data
  const status = !value || !shapeOk ? null
    : !settled ? { tone: 'text-ink-400', text: 'Checking…', icon: null }
    : q.data!.available ? { tone: 'text-emerald-300', text: 'Available', icon: <Check size={14} /> }
    : { tone: 'text-rose-300', text: 'Taken. Try another one.', icon: <X size={14} /> }

  return (
    <div>
      <label className="label" htmlFor={id}>Username</label>
      <input id={id} className="input font-mono" required={!fromName} autoComplete="off" autoCapitalize="none" spellCheck={false}
        minLength={3} maxLength={30} pattern="[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]" title={RULE}
        value={value} onChange={(e) => { setEdited(true); onChange(e.target.value.toLowerCase().replace(/\s+/g, '')) }} />
      <Err for={id} />
      {status && <p className={`mt-1 flex items-center gap-1 text-xs ${status.tone}`} data-testid="username-status" aria-live="polite">{status.icon}{status.text}</p>}
      {!status && !value && <p className="mt-1 text-xs text-ink-400">{fromName ? 'Filled in from the name. They sign in with this or their email.' : 'They can sign in with this or their email.'}</p>}
    </div>
  )
}
