import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Send } from 'lucide-react'
import { useCreateAnnouncement, useOverview } from '../../../lib/queries'
import { audienceOptions, isRecipient, parseTarget, reachablePeople } from '../../../lib/announce'
import { useAuth } from '../../../auth/AuthProvider'
import { useCan } from '../../../lib/perms'
import { errorMessage } from '../../../lib/supabase'
import { PersonPicker } from './PersonPicker'
import { Busy } from '../../../components/Busy'

/** Write and send. The list of audiences and people follows the sender's rights (enforced again in the database). */
export function Composer() {
  const { profile: me } = useAuth()
  const { isSuper, batches } = useCan()
  const overview = useOverview()
  const create = useCreateAnnouncement()
  const options = useMemo(() => audienceOptions(isSuper, batches), [isSuper, batches])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [target, setTarget] = useState(options[0]?.value ?? 'person')
  const [person, setPerson] = useState<string | null>(null)

  const rows = overview.data ?? []
  const people = useMemo(() => reachablePeople(rows, isSuper, me?.id ?? ''), [rows, isSuper, me?.id])
  const [audience, value] = parseTarget(target, person)
  const reach = rows.filter((p) => p.is_active && p.id !== me?.id && isRecipient(p, audience, value)).length
  const groups = [...new Set(options.map((o) => o.group))]

  const send = () => {
    if (!title.trim()) return toast.error('Write a title.')
    if (audience === 'person' && !value) return toast.error('Pick the person to send it to.')
    create.mutate(
      { title: title.trim(), body: body.trim(), audience, audience_value: value },
      {
        onSuccess: (row) => {
          toast.success(audience === 'person' ? `Sent to ${row.audience_label ?? 'them'}` : `Sent to ${reach} ${reach === 1 ? 'person' : 'people'}`)
          setTitle(''); setBody(''); setPerson(null)
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  }

  return (
    <div className="card p-5">
      <label className="label" htmlFor="ann-title">Title</label>
      <input id="ann-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. No class on Friday" />
      <label className="label mt-4" htmlFor="ann-body">Message</label>
      <textarea id="ann-body" className="input min-h-28" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Details (optional)" />
      <div className="mt-4">
        <label className="label" htmlFor="ann-to">Send to</label>
        <select id="ann-to" className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      {audience === 'person' && (
        <div className="mt-3">
          <PersonPicker people={people} value={person} onChange={setPerson} />
          {!isSuper && <p className="mt-1.5 text-xs text-ink-400">You can write to your students and to the super admin.</p>}
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <button className="btn-primary" onClick={send} disabled={create.isPending || (audience === 'person' && !person)}>
          <Busy busy={create.isPending} text="Sending…" icon={<Send size={16} />}>{audience === 'person' ? 'Send' : `Send to ${reach}`}</Busy>
        </button>
      </div>
    </div>
  )
}
