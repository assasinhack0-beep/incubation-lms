/** Page chunks, in one place so the current page can start downloading before React even
 *  runs (main.tsx) and likely next pages can be fetched on idle / hover (prefetchRoute). */
export const pages = {
  StudentHome: () => import('./pages/student/StudentHome'),
  StudentLevel: () => import('./pages/student/StudentLevel'),
  StudentOutreach: () => import('./pages/student/StudentOutreach'),
  StudentCertificate: () => import('./pages/student/StudentCertificate'),
  Settings: () => import('./pages/student/StudentSettings'),
  AdminOverview: () => import('./pages/admin/AdminOverview'),
  AdminStudent: () => import('./pages/admin/AdminStudent'),
  AdminReview: () => import('./pages/admin/AdminReview'),
  AdminUsers: () => import('./pages/admin/users/AdminUsers'),
  AdminRoadmaps: () => import('./pages/admin/AdminRoadmaps'),
  AdminAttendance: () => import('./pages/admin/attendance/AdminAttendance'),
  AdminAnnouncements: () => import('./pages/admin/announcements/AdminAnnouncements'),
  AdminAudit: () => import('./pages/admin/AdminAudit'),
  AdminReports: () => import('./pages/admin/reports/AdminReports'),
  StudentReport: () => import('./pages/admin/reports/StudentReport'),
  AdminCertificates: () => import('./pages/admin/certificates/AdminCertificates'),
  Verify: () => import('./pages/Verify'),
}
type Page = keyof typeof pages

const RULES: [RegExp, Page][] = [
  [/^\/app\/?$/, 'StudentHome'], [/^\/app\/level\//, 'StudentLevel'], [/^\/app\/outreach/, 'StudentOutreach'], [/^\/app\/certificate/, 'StudentCertificate'],
  [/^\/(app|admin)\/settings/, 'Settings'], [/^\/admin\/?$/, 'AdminOverview'], [/^\/admin\/students\//, 'AdminStudent'],
  [/^\/admin\/review/, 'AdminReview'], [/^\/admin\/users/, 'AdminUsers'], [/^\/admin\/roadmaps/, 'AdminRoadmaps'],
  [/^\/admin\/attendance/, 'AdminAttendance'], [/^\/admin\/announcements/, 'AdminAnnouncements'], [/^\/admin\/audit/, 'AdminAudit'],
  [/^\/admin\/reports\/.+/, 'StudentReport'], [/^\/admin\/reports/, 'AdminReports'],
  [/^\/admin\/certificates/, 'AdminCertificates'], [/^\/verify\//, 'Verify'],
]

const started = new Set<Page>()
/** Start loading the chunk for a path (no-op if already started or unknown). Failures are ignored:
 *  the real navigation retries and shows its own error. */
export function prefetchRoute(path: string) {
  const hit = RULES.find(([re]) => re.test(path))
  if (!hit || started.has(hit[1])) return
  started.add(hit[1])
  pages[hit[1]]().catch(() => started.delete(hit[1]))
}

/** After the page is idle, fetch where people usually go next (small chunks, cached by the SW). */
export function prefetchLikely(paths: string[]) {
  const go = () => paths.forEach(prefetchRoute)
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 })
  else setTimeout(go, 2500)
}
