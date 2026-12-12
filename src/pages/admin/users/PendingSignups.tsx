import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Check, Pencil, Trash2 } from 'lucide-react'
import { TRACK_BY_ID, type TrackId } from '../../../content'
import { Busy } from '../../../components/Busy'
import { Empty, Modal } from '../../../components/ui'
import { Form, FormError, Err } from '../../../components/Form'
import { useCan, batchLabel } from '../../../lib/perms'
import { errorMessage } from '../../../lib/supabase'
import { useDecideSignup, type PendingSignup } from '../../../lib/signup'
import type { Batch } from '../../../lib/types'
import { RoleFields } from './RoleFields'
import { UsernameField } from './UsernameField'

const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Item 22: self sign-ups waiting for a trainer (who can add students in that batch). */
export function PendingSignups({ rows }: { rows: PendingSignup[] }) {
  const decide = useDecideSignup()
  const [edit, setEdit] = useState<PendingSignup | null>(null)
  const [reject, setReject] = useState<PendingSignup | null>(null)
  const [doing, setDoing] = useState('')

  const approve = (r: PendingSignup) => {
    setDoing(r.id)
    decide.mutate({ id: r.id, approve: true }, {
      onSuccess: () => toast.success(`${r.full_name} approved`),
      onError: (e) => toast.error(errorMessage(e)),
      onSettled: () => setDoing(''),
    })
  }

  if (!rows.length) return <Empty icon="users" title="No sign-ups waiting" text="New students who sign up while approval is on show up here." />
  return (
    <>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2" data-testid="pending-list">
        {rows.map((r) => (
          <li key={r.id} className="card min-w-0 p-4" data-testid="pending-signup">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{r.full_name}</p>
                <p className="truncate font-mono text-xs text-ink-300">{r.username}</p>
                {r.email && <p className="truncate text-xs text-ink-400">{r.email}</p>}
              </div>
              <span className="shrink-0 rounded-md bg-amber-400/10 px-2 py-0.5 text-xs font-semibold text-amber-200">Waiting</span>
            </div>
            <p className="mt-2 text-sm text-ink-300">{TRACK_BY_ID[r.track_id]?.title} · {batchLabel(r.batch)}</p>
            <p className="text-xs text-ink-400">Signed up {when(r.created_at)}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn bg-emerald-500 py-2 text-paper hover:bg-emerald-600" onClick={() => approve(r)} disabled={decide.isPending}>
                <Busy busy={doing === r.id} text="Approving…" icon={<Check size={15} />}>Approve</Busy>
              </button>
              <button className="btn-ghost py-2" onClick={() => setEdit(r)} disabled={decide.isPending}><Pencil size={15} /> Fix and approve</button>
              <button className="btn-ghost py-2 text-rose-300" onClick={() => setReject(r)} disabled={decide.isPending}><Trash2 size={15} /> Reject</button>
            </div>
          </li>
        ))}
      </ul>
      <FixModal row={edit} onClose={() => setEdit(null)} />
      <RejectModal row={reject} onClose={() => setReject(null)} />
    </>
  )
}

function FixModal({ row, onClose }: { row: PendingSignup | null; onClose: () => void }) {
  const decide = useDecideSignup()
  const { batches: myBatches } = useCan()
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [track, setTrack] = useState<TrackId | ''>('')
  const [batch, setBatch] = useState<Batch | ''>('')
  useEffect(() => { if (row) { setName(row.full_name); setUsername(row.username); setTrack(row.track_id); setBatch(row.batch); decide.reset() } }, [row])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!row || !track || !batch) return
    decide.mutate({ id: row.id, approve: true, full_name: name, username, track, batch }, {
      onSuccess: () => { toast.success(`${name} approved`); onClose() },
    })
  }
  return (
    <Modal open={!!row} onClose={onClose} title="Fix and approve" wide>
      <Form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="fx-name">Full name</label><input id="fx-name" className="input" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /><Err for="fx-name" /></div>
          {row && <UsernameField key={row.id} id="fx-username" value={username} onChange={setUsername} name={name} userId={row.id} />}
        </div>
        <RoleFields role="student" setRole={() => {}} roles={['student']} track={track} setTrack={setTrack} batch={batch} setBatch={setBatch} batchOptions={myBatches} />
        <FormError text={decide.error ? errorMessage(decide.error) : ''} />
        <button className="btn-primary" disabled={decide.isPending}><Busy busy={decide.isPending} text="Approving…" icon={<Check size={16} />}>Approve</Busy></button>
      </Form>
    </Modal>
  )
}

function RejectModal({ row, onClose }: { row: PendingSignup | null; onClose: () => void }) {
  const decide = useDecideSignup()
  const go = () => row && decide.mutate({ id: row.id, approve: false }, {
    onSuccess: () => { toast.success(`Sign-up of ${row.full_name} rejected`); onClose() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Modal open={!!row} onClose={onClose} title="Reject sign-up">
      <p className="text-sm text-ink-300">This deletes the account of <b className="text-ink-100">{row?.full_name}</b> ({row?.username}). They can sign up again while sign-up is on.</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn bg-rose-500 text-paper hover:bg-rose-600" onClick={go} disabled={decide.isPending}>
          <Busy busy={decide.isPending} text="Rejecting…" icon={<Trash2 size={16} />}>Reject and delete</Busy>
        </button>
      </div>
    </Modal>
  )
}
