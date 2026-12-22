import { Suspense, useMemo } from 'react'
import { lazyPage } from './lib/chunks'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Award, ClipboardCheck, LayoutDashboard, Map, Megaphone, Settings, Users, BookOpen, MapPin, Bell, ScrollText, FileBarChart } from 'lucide-react'
import { useAuth } from './auth/AuthProvider'
import { configMissing } from './lib/supabase'
import { Layout, type NavItem } from './components/Layout'
import { Empty, PageLoader } from './components/ui'
import { BrandLoader } from './components/BrandLoader'
import { useLeaveRequests, useReviewQueue } from './lib/queries'
import { usePendingSignups } from './lib/signup'
import { useStudentTrack } from './lib/useStudentTrack'
import Login from './pages/Login'
import { MfaChallenge } from './pages/MfaChallenge'
import { Waiting } from './pages/student/Waiting'
import { LocationGate } from './components/LocationGate'
import { isStaff, useCan, type Perm } from './lib/perms'
import { pages } from './routes'
import NotFound from './components/NotFound'
import { ErrorScreen } from './components/ErrorBoundary'
import { explain } from './lib/errors'

// Route-level code splitting: students never download admin code and vice versa (chunks in routes.ts).
const StudentHome = lazyPage(pages.StudentHome, 'StudentHome')
const StudentLevel = lazyPage(pages.StudentLevel, 'StudentLevel')
const StudentOutreach = lazyPage(pages.StudentOutreach, 'StudentOutreach')
const SettingsPage = lazyPage(pages.Settings, 'Settings')
const AdminOverview = lazyPage(pages.AdminOverview, 'AdminOverview')
const AdminStudent = lazyPage(pages.AdminStudent, 'AdminStudent')
const AdminReview = lazyPage(pages.AdminReview, 'AdminReview')
const AdminUsers = lazyPage(pages.AdminUsers, 'AdminUsers')
const AdminRoadmaps = lazyPage(pages.AdminRoadmaps, 'AdminRoadmaps')
const AdminAttendance = lazyPage(pages.AdminAttendance, 'AdminAttendance')
const AdminAnnouncements = lazyPage(pages.AdminAnnouncements, 'AdminAnnouncements')
const AdminAudit = lazyPage(pages.AdminAudit, 'AdminAudit')
const AdminReports = lazyPage(pages.AdminReports, 'AdminReports')
const StudentReport = lazyPage(pages.StudentReport, 'StudentReport')
const StudentCertificate = lazyPage(pages.StudentCertificate, 'StudentCertificate')
const AdminCertificates = lazyPage(pages.AdminCertificates, 'AdminCertificates')
const Verify = lazyPage(pages.Verify, 'Verify')
const Signup = lazyPage(() => import('./pages/signup/Signup'), 'Signup')

export default function App() {
  const { session, profile, loading, profileError, signOut, mfaNeeded } = useAuth()
  const { pathname } = useLocation()

  // Public certificate check: works signed out, for anyone who scans the QR code.
  if (pathname.startsWith('/verify/')) return <Suspense fallback={<PageLoader />}><Verify /></Suspense>

  if (configMissing) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <Empty icon="setup" title="Supabase is not configured" text="Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see README) and redeploy." />
      </div>
    )
  }
  if (loading) return <BrandLoader />
  if (!session) return pathname === '/signup' ? <Suspense fallback={<PageLoader />}><Signup /></Suspense> : <Login />
  if (mfaNeeded) return <MfaChallenge />
  if (profileError && explain(profileError).kind !== 'missing') {
    // Could not load the account (server busy, no access…): say so, instead of "not set up".
    return <div className="p-6"><ErrorScreen error={profileError} onRetry={() => location.reload()} /></div>
  }
  if (profileError || !profile) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <Empty icon="hidden" title="Account not set up" text="This login has no profile. Ask your trainer to add you from the admin panel.">
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </Empty>
      </div>
    )
  }
  if (profile.signup === 'pending') return <Waiting />
  if (!profile.is_active) {
    return (
      <div className="grid min-h-full place-items-center p-6">
        <Empty icon="paused" title="Account paused" text="Your account is inactive. Please contact your trainer.">
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </Empty>
      </div>
    )
  }

  return (
    <Suspense fallback={<PageLoader />}>
      {isStaff(profile) ? <AdminRoutes /> : <LocationGate><StudentRoutes /></LocationGate>}
    </Suspense>
  )
}

function StudentRoutes() {
  const { profile } = useAuth()
  const s = useStudentTrack(profile!.id, profile!.track_id)
  const outreachUnlocked = !!s.state?.levels.find((l) => l.level.kind === 'outreach')?.unlocked
  const finished = !!s.state?.levels.length && s.state.levels.every((l) => l.complete)
  const nav: NavItem[] = [
    { to: '/app', label: 'Roadmap', icon: Map, end: true },
    { to: '/app/outreach', label: 'Outreach', icon: Megaphone, locked: !outreachUnlocked },
    { to: '/app/certificate', label: 'Certificate', short: 'Certificate', icon: Award, locked: !finished },
    { to: '/app/settings', label: 'Settings', icon: Settings },
  ]
  return (
    <Routes>
      <Route element={<Layout nav={nav} />}>
        <Route path="/app" element={<StudentHome />} />
        <Route path="/app/level/:slug" element={<StudentLevel />} />
        <Route path="/app/outreach" element={<StudentOutreach />} />
        <Route path="/app/certificate" element={<StudentCertificate />} />
        <Route path="/app/settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound home="/app" />} />
      </Route>
      {/* Home, and links meant for trainers (e.g. after someone else signed in on this device). */}
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="/admin/*" element={<Navigate to="/app" replace />} />
      <Route path="/login" element={<Navigate to="/app" replace />} />
      <Route path="/signup" element={<Navigate to="/app" replace />} />
    </Routes>
  )
}

/** Pages a trainer may open; buttons inside pages are hidden per permission too. The database enforces all of it. */
const PEOPLE_PERMS: Perm[] = ['students.create', 'students.edit', 'students.delete', 'passwords.reset']

function AdminRoutes() {
  const { can, isSuper } = useCan()
  const queue = useReviewQueue(can('review'))
  const leaves = useLeaveRequests('staff', can('attendance'))
  const leavesWaiting = (leaves.data ?? []).filter((r) => r.status === 'pending').length
  const people = isSuper || PEOPLE_PERMS.some(can)
  const signups = usePendingSignups(can('students.create')) // item 22
  const allow = { review: can('review'), attendance: can('attendance'), announcements: can('announcements'), people, audit: isSuper, certificates: can('certificates') }
  const nav: NavItem[] = useMemo(
    () =>
      [
        { to: '/admin', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
        allow.review && { to: '/admin/review', label: 'Review', icon: ClipboardCheck, badge: queue.data?.length },
        allow.attendance && { to: '/admin/attendance', label: 'Attendance', short: 'Attend', icon: MapPin, badge: leavesWaiting },
        allow.people && { to: '/admin/users', label: 'People', icon: Users, badge: signups.data?.length },
        allow.announcements && { to: '/admin/announcements', label: 'Announcements', short: 'Announce', icon: Bell },
        { to: '/admin/reports', label: 'Reports', icon: FileBarChart },
        allow.certificates && { to: '/admin/certificates', label: 'Certificates', icon: Award },
        { to: '/admin/roadmaps', label: 'Roadmaps', icon: BookOpen },
        allow.audit && { to: '/admin/audit', label: 'Audit log', icon: ScrollText },
        { to: '/admin/settings', label: 'Settings', icon: Settings },
      ].filter(Boolean) as NavItem[],
    [queue.data?.length, leavesWaiting, signups.data?.length, allow.review, allow.attendance, allow.people, allow.announcements, allow.audit, allow.certificates],
  )
  const only = (ok: boolean, el: React.ReactNode) => (ok ? el : <Navigate to="/admin" replace />)
  return (
    <Routes>
      <Route element={<Layout nav={nav} />}>
        <Route path="/admin" element={<AdminOverview />} />
        <Route path="/admin/review" element={only(allow.review, <AdminReview />)} />
        <Route path="/admin/users" element={only(allow.people, <AdminUsers />)} />
        <Route path="/admin/roadmaps" element={<AdminRoadmaps />} />
        <Route path="/admin/attendance" element={only(allow.attendance, <AdminAttendance />)} />
        <Route path="/admin/announcements" element={only(allow.announcements, <AdminAnnouncements />)} />
        <Route path="/admin/audit" element={only(allow.audit, <AdminAudit />)} />
        <Route path="/admin/reports" element={<AdminReports />} />
        <Route path="/admin/certificates" element={only(allow.certificates, <AdminCertificates />)} />
        <Route path="/admin/reports/:id" element={<StudentReport />} />
        <Route path="/admin/students/:id" element={<AdminStudent />} />
        <Route path="/admin/students/:id/level/:slug" element={<AdminStudent />} />
        <Route path="/admin/settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound home="/admin" />} />
      </Route>
      <Route path="/" element={<Navigate to="/admin" replace />} />
      <Route path="/app/*" element={<Navigate to="/admin" replace />} />
      <Route path="/login" element={<Navigate to="/admin" replace />} />
      <Route path="/signup" element={<Navigate to="/admin" replace />} />
    </Routes>
  )
}
