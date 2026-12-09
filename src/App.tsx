import { lazy, Suspense, useMemo } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { ClipboardCheck, LayoutDashboard, Map, Megaphone, Settings, Users, BookOpen, MapPin, Bell } from 'lucide-react'
import { useAuth } from './auth/AuthProvider'
import { configMissing } from './lib/supabase'
import { Layout, type NavItem } from './components/Layout'
import { Empty, PageLoader } from './components/ui'
import { useReviewQueue } from './lib/queries'
import { useStudentTrack } from './lib/useStudentTrack'
import Login from './pages/Login'
import { LocationGate } from './components/LocationGate'

// Route-level code splitting: students never download admin code and vice versa.
const StudentHome = lazy(() => import('./pages/student/StudentHome'))
const StudentLevel = lazy(() => import('./pages/student/StudentLevel'))
const StudentOutreach = lazy(() => import('./pages/student/StudentOutreach'))
const SettingsPage = lazy(() => import('./pages/student/StudentSettings'))
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview'))
const AdminStudent = lazy(() => import('./pages/admin/AdminStudent'))
const AdminReview = lazy(() => import('./pages/admin/AdminReview'))
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'))
const AdminRoadmaps = lazy(() => import('./pages/admin/AdminRoadmaps'))
const AdminAttendance = lazy(() => import('./pages/admin/AdminAttendance'))
const AdminAnnouncements = lazy(() => import('./pages/admin/AdminAnnouncements'))

export default function App() {
  const { session, profile, loading, profileError, signOut } = useAuth()

  if (configMissing) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <Empty icon="🔧" title="Supabase is not configured" text="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see README) and redeploy." />
      </div>
    )
  }
  if (loading) return <PageLoader />
  if (!session) return <Login />
  if (profileError || !profile) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <Empty icon="🙈" title="Account not set up" text="This login has no profile. Ask your trainer to add you from the admin panel.">
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </Empty>
      </div>
    )
  }
  if (!profile.is_active) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <Empty icon="⏸️" title="Account paused" text="Your account is inactive. Please contact your trainer.">
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </Empty>
      </div>
    )
  }

  return (
    <Suspense fallback={<PageLoader />}>
      {profile.role === 'admin' ? <AdminRoutes /> : <LocationGate><StudentRoutes /></LocationGate>}
    </Suspense>
  )
}

function StudentRoutes() {
  const { profile } = useAuth()
  const s = useStudentTrack(profile!.id, profile!.track_id)
  const outreachUnlocked = !!s.state?.levels.find((l) => l.level.kind === 'outreach')?.unlocked
  const nav: NavItem[] = [
    { to: '/app', label: 'Roadmap', icon: Map, end: true },
    { to: '/app/outreach', label: 'Outreach', icon: Megaphone, locked: !outreachUnlocked },
    { to: '/app/settings', label: 'Settings', icon: Settings },
  ]
  return (
    <Routes>
      <Route element={<Layout nav={nav} />}>
        <Route path="/app" element={<StudentHome />} />
        <Route path="/app/level/:slug" element={<StudentLevel />} />
        <Route path="/app/outreach" element={<StudentOutreach />} />
        <Route path="/app/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  )
}

function AdminRoutes() {
  const queue = useReviewQueue()
  const nav: NavItem[] = useMemo(
    () => [
      { to: '/admin', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
      { to: '/admin/review', label: 'Review', icon: ClipboardCheck, badge: queue.data?.length },
      { to: '/admin/attendance', label: 'Attendance', short: 'Attend', icon: MapPin },
      { to: '/admin/users', label: 'People', icon: Users },
      { to: '/admin/announcements', label: 'Announcements', short: 'Announce', icon: Bell },
      { to: '/admin/roadmaps', label: 'Roadmaps', icon: BookOpen, desktopOnly: true },
      { to: '/admin/settings', label: 'Settings', icon: Settings },
    ],
    [queue.data?.length],
  )
  return (
    <Routes>
      <Route element={<Layout nav={nav} />}>
        <Route path="/admin" element={<AdminOverview />} />
        <Route path="/admin/review" element={<AdminReview />} />
        <Route path="/admin/users" element={<AdminUsers />} />
        <Route path="/admin/roadmaps" element={<AdminRoadmaps />} />
        <Route path="/admin/attendance" element={<AdminAttendance />} />
        <Route path="/admin/announcements" element={<AdminAnnouncements />} />
        <Route path="/admin/students/:id" element={<AdminStudent />} />
        <Route path="/admin/students/:id/level/:slug" element={<AdminStudent />} />
        <Route path="/admin/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  )
}
