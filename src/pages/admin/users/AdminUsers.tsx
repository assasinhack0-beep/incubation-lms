import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { useOverview } from '../../../lib/queries'
import { useCan } from '../../../lib/perms'
import type { Profile } from '../../../lib/types'
import { PageHeader } from '../../../components/Layout'
import { Empty, PageLoader } from '../../../components/ui'
import { UsersTable } from './UsersTable'
import { AddUserModal } from './AddUserModal'
import { EditUserModal } from './EditUserModal'
import { ResetPasswordModal } from './ResetPasswordModal'
import { DeleteUserModal } from './DeleteUserModal'
import { useTitle } from '../../../lib/useTitle'
import { throwIfFailed } from '../../../lib/errors'
import { usePendingSignups } from '../../../lib/signup'
import { cx } from '../../../components/ui'
import { PendingSignups } from './PendingSignups'

export default function AdminUsers() {
  useTitle('People')
  const q = useOverview()
  throwIfFailed(q.error, !!q.data)
  const { can, isSuper } = useCan()
  const [params, setParams] = useSearchParams()
  const canAdd = isSuper || can('students.create')
  const [adding, setAdding] = useState(canAdd && params.get('new') === '1')
  const [edit, setEdit] = useState<Profile | null>(null)
  const [reset, setReset] = useState<Profile | null>(null)
  const [del, setDel] = useState<Profile | null>(null)
  const pending = usePendingSignups(canAdd)
  const waiting = pending.data?.length ?? 0
  const tab = canAdd && params.get('tab') === 'signups' ? 'signups' : 'people'
  const show = (t: string) => setParams(t === 'signups' ? { tab: t } : {}, { replace: true })

  useEffect(() => {
    if (params.get('new') === '1') { if (canAdd) setAdding(true); setParams({}, { replace: true }) }
  }, [params, setParams, canAdd])

  if (q.isLoading) return <PageLoader />
  const users = q.data ?? []
  const staff = users.filter((u) => u.role !== 'student').length

  return (
    <div>
      <PageHeader title="Students & trainers" subtitle={`${users.length - staff} students · ${staff} trainers`}>
        {canAdd && <button className="btn-primary" onClick={() => setAdding(true)}><UserPlus size={16} /> {isSuper ? 'Add person' : 'Add student'}</button>}
      </PageHeader>
      {canAdd && (waiting > 0 || tab === 'signups') && (
        <div className="mb-4 flex gap-1 rounded-xl border border-white/[0.08] p-1 sm:w-fit" role="tablist" aria-label="People">
          {(['people', 'signups'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => show(t)}
              className={cx('flex-1 rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap sm:flex-none sm:px-4', tab === t ? 'bg-primary text-paper' : 'text-ink-300 hover:bg-white/5')}>
              {t === 'people' ? 'People' : <><span className="sm:hidden">Sign-ups</span><span className="hidden sm:inline">Pending sign-ups</span></>}
              {t === 'signups' && waiting > 0 && <span className="ml-2 rounded-full bg-amber-400 px-1.5 text-xs text-ink-900" aria-label={`${waiting} waiting`}>{waiting}</span>}
            </button>
          ))}
        </div>
      )}
      {tab === 'signups' ? <PendingSignups rows={pending.data ?? []} />
        : users.length === 0 ? <Empty icon="users" title="No users yet" /> : <UsersTable users={users} onEdit={setEdit} onReset={setReset} onDelete={setDel} />}
      <AddUserModal open={adding} onClose={() => setAdding(false)} />
      <EditUserModal user={edit} onClose={() => setEdit(null)} onResetPassword={() => { setReset(edit); setEdit(null) }} />
      <ResetPasswordModal user={reset} onClose={() => setReset(null)} />
      <DeleteUserModal user={del} onClose={() => setDel(null)} />
    </div>
  )
}
