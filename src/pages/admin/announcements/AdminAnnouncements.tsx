import { PageHeader } from '../../../components/Layout'
import { useTitle } from '../../../lib/useTitle'
import { Composer } from './Composer'
import { SentList } from './SentList'

export default function AdminAnnouncements() {
  useTitle('Announcements')
  return (
    <div className="max-w-3xl">
      <PageHeader title="Announcements" subtitle="Students see them on their home screen, trainers on their dashboard. Everyone who turned notifications on also gets one." />
      <Composer />
      <h2 className="mt-8 mb-3 text-lg font-extrabold">Sent</h2>
      <SentList />
    </div>
  )
}
