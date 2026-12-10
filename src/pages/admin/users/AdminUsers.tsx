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
      {users.length === 0 ? <Empty icon="users" title="No users yet" /> : <UsersTable users={users} onEdit={setEdit} onReset={setReset} onDelete={setDel} />}
      <AddUserModal open={adding} onClose={() => setAdding(false)} />
      <EditUserModal user={edit} onClose={() => setEdit(null)} />
      <ResetPasswordModal user={reset} onClose={() => setReset(null)} />
      <DeleteUserModal user={del} onClose={() => setDel(null)} />
    </div>
  )
}
