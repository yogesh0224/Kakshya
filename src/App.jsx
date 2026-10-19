import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import PublicLandingPage from './pages/PublicLandingPage'
import WorkspaceHome from './pages/WorkspaceHome'
const SharedMaterialsPage = lazy(() => import('./pages/SharedMaterialsPage'))
const TeachingAccessPage = lazy(() => import('./pages/TeachingAccessPage'))
import UnifiedClassesPage from './pages/UnifiedClassesPage'
const CreateClassPage = lazy(() => import('./pages/CreateClassPage'))
const ClassOverviewPage = lazy(() => import('./pages/ClassOverviewPage'))
const ClassResourcesPage = lazy(() => import('./pages/ClassResourcesPage'))
const ClassStudentsPage = lazy(() => import('./pages/ClassStudentsPage'))
const LibraryPage = lazy(() => import('./pages/LibraryPage'))
const LivePreflightPage = lazy(() => import('./pages/LivePreflightPage'))
const LiveTeachingPage = lazy(() => import('./pages/LiveTeachingPage'))
const SessionSummaryPage = lazy(() => import('./pages/SessionSummaryPage'))
const StudentClassesPage = lazy(() => import('./pages/StudentClassesPage'))
const StudentClassPage = lazy(() => import('./pages/StudentClassPage'))
const StudentLiveJoinPage = lazy(() => import('./pages/StudentLiveJoinPage'))
const StudentLiveStagePage = lazy(() => import('./pages/StudentLiveStagePage'))
const StudentClassResourcesPage = lazy(() => import('./pages/StudentClassResourcesPage'))
const ClassMemoryPage = lazy(() => import('./pages/ClassMemoryPage'))
const ClassNotebookPage = lazy(() => import('./pages/ClassNotebookPage'))
const StudentResourcePage = lazy(() => import('./pages/StudentResourcePage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const JoinClassPage = lazy(() => import('./pages/JoinClassPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))
const AdminOverviewPage = lazy(() => import('./pages/AdminOverviewPage'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))
const AdminClassesPage = lazy(() => import('./pages/AdminClassesPage'))
const AdminTeachingRequestsPage = lazy(() => import('./pages/AdminTeachingRequestsPage'))
const AdminSupportCasesPage = lazy(() => import('./pages/AdminSupportCasesPage'))
const AdminAuditPage = lazy(() => import('./pages/AdminAuditPage'))
const AdminAccountCreatePage = lazy(() => import('./pages/AdminAccountCreatePage'))
const AdminUserManagePage = lazy(() => import('./pages/AdminUserManagePage'))
const AdminSubscriptionsPage = lazy(() => import('./pages/AdminSubscriptionsPage'))
const SupportPage = lazy(() => import('./pages/SupportPage'))
import {
  AccountLoginPage,
  AccountRegisterPage,
  ForgotPasswordPage,
  ManagedPasswordChangePage,
  ResetPasswordPage,
} from './pages/AuthPages'
import { getAuthSession } from './lib/localAuth'
import { hydrateAuthentication, requestKakshya } from './lib/authenticateApi'
import { hydrateClassrooms } from './lib/classroomsApi'
import { canManageClass, canStudentAccessClass } from './lib/localMemberships'
import { canCreateClass, canEnterTeachingSession, canStartTeachingSession, hasTeachingAccess } from './lib/localTeachingAccess'

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

function RequireAuth({ children }) {
  const location = useLocation()
  const session = getAuthSession()

  if (!session) {
    return <Navigate to="/auth/login" replace state={{ from: location.pathname + location.search }} />
  }

  if (session.mustChangePassword && location.pathname !== '/auth/change-password') {
    return <Navigate to="/auth/change-password" replace />
  }

  return children
}

function RequireAdmin({ children }) {
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!session.isStaff) return <Navigate to="/app" replace />

  return children
}

function RequireTeachingEntitlement({ children }) {
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!hasTeachingAccess(session.userId)) return <Navigate to="/teach" replace />

  return children
}

function RequireClassCreationAccess({ children }) {
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!canCreateClass(session.userId)) return <Navigate to="/teach" replace />

  return children
}

function RequireLiveTeachingStartAccess({ children }) {
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!canStartTeachingSession(session.userId)) return <Navigate to="/teach" replace />

  return children
}

function RequireActiveTeachingSession({ children }) {
  const { classId } = useParams()
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!canEnterTeachingSession(session.userId, classId)) return <Navigate to={'/classes/' + classId + '/start'} replace />

  return children
}

function RequireTeachingClassAccess({ children }) {
  const { classId } = useParams()
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!canManageClass(session.userId, classId)) return <Navigate to="/app" replace />

  return children
}

function PublicAuthRoute({ children }) {
  const session = getAuthSession()
  if (session) return <Navigate to="/app" replace />
  return children
}

function RedirectClassOverview() {
  const { classId } = useParams()
  return <Navigate to={'/classes/' + classId} replace />
}

function RequireStudentClassAccess({ children }) {
  const { classId } = useParams()
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!canStudentAccessClass(session.userId, classId)) return <Navigate to="/app" replace />

  return children
}

function LoadingWorkspace() {
  return (
    <div className="min-h-screen bg-[#F8FAFD] px-5 py-7 text-[#344054]" role="status" aria-label="Loading Kakshya">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-[#2563EB]/15" aria-hidden="true" />
          <span className="text-lg font-bold tracking-tight">Kakshya</span>
        </div>
        <div className="mt-10 animate-pulse space-y-5" aria-hidden="true">
          <div className="h-8 w-60 max-w-full rounded-lg bg-[#E2E8F0]" />
          <div className="h-4 w-96 max-w-full rounded-lg bg-[#E2E8F0]" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-40 rounded-xl bg-[#E2E8F0]" />
            <div className="h-40 rounded-xl bg-[#E2E8F0]" />
          </div>
        </div>
        <p className="mt-5 text-sm text-[#667085]">Loading your classroom workspace…</p>
      </div>
    </div>
  )
}

function AppRoutes() {
  return (
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <ScrollToTop />
      <Suspense fallback={<LoadingWorkspace />}>
        <Routes>
        <Route path="/auth" element={<PublicAuthRoute><Navigate to="/auth/login" replace /></PublicAuthRoute>} />
        <Route path="/auth/login" element={<PublicAuthRoute><AccountLoginPage /></PublicAuthRoute>} />
        <Route path="/auth/register" element={<PublicAuthRoute><AccountRegisterPage /></PublicAuthRoute>} />
        <Route path="/auth/teacher/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/teacher/register" element={<Navigate to="/auth/register" replace />} />
        <Route path="/auth/student/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/forgot-password" element={<PublicAuthRoute><ForgotPasswordPage /></PublicAuthRoute>} />
        <Route path="/auth/reset-password" element={<PublicAuthRoute><ResetPasswordPage /></PublicAuthRoute>} />
        <Route path="/auth/change-password" element={<RequireAuth><ManagedPasswordChangePage /></RequireAuth>} />

        <Route path="/join" element={<JoinClassPage />} />
        <Route path="/join/:code" element={<JoinClassPage />} />

        <Route path="/" element={<PublicLandingPage />} />
        <Route path="/admin" element={<RequireAuth><RequireAdmin><AdminOverviewPage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/users" element={<RequireAuth><RequireAdmin><AdminUsersPage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/users/new" element={<RequireAuth><RequireAdmin><AdminAccountCreatePage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/users/:userId" element={<RequireAuth><RequireAdmin><AdminUserManagePage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/subscriptions" element={<RequireAuth><RequireAdmin><AdminSubscriptionsPage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/teaching" element={<RequireAuth><RequireAdmin><AdminTeachingRequestsPage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/support" element={<RequireAuth><RequireAdmin><AdminSupportCasesPage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/audit" element={<RequireAuth><RequireAdmin><AdminAuditPage /></RequireAdmin></RequireAuth>} />
        <Route path="/admin/classes" element={<RequireAuth><RequireAdmin><AdminClassesPage /></RequireAdmin></RequireAuth>} />

        <Route path="/app" element={<RequireAuth><WorkspaceHome /></RequireAuth>} />
        <Route path="/materials" element={<RequireAuth><SharedMaterialsPage /></RequireAuth>} />
        <Route path="/teach" element={<RequireAuth><TeachingAccessPage /></RequireAuth>} />
        <Route path="/classes" element={<RequireAuth><UnifiedClassesPage /></RequireAuth>} />
        <Route path="/teaching/classes" element={<RequireAuth><Navigate to="/classes" replace /></RequireAuth>} />
        <Route path="/classes/new" element={<RequireAuth><RequireClassCreationAccess><CreateClassPage /></RequireClassCreationAccess></RequireAuth>} />
        <Route path="/classes/:classId" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassOverviewPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/resources" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassResourcesPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/memories" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassNotebookPage audience="teacher" /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/students" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassStudentsPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/assignments" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><RedirectClassOverview /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/library" element={<RequireAuth><RequireTeachingEntitlement><LibraryPage /></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/start" element={<RequireAuth><RequireLiveTeachingStartAccess><RequireTeachingClassAccess><LivePreflightPage /></RequireTeachingClassAccess></RequireLiveTeachingStartAccess></RequireAuth>} />
        <Route path="/classes/:classId/live" element={<RequireAuth><RequireActiveTeachingSession><RequireTeachingClassAccess><LiveTeachingPage /></RequireTeachingClassAccess></RequireActiveTeachingSession></RequireAuth>} />
        <Route path="/classes/:classId/live/summary" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><SessionSummaryPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/memory/:sessionId" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassMemoryPage audience="teacher" /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="/support" element={<RequireAuth><SupportPage /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />
        <Route path="/settings/profile" element={<RequireAuth><SettingsPage section="profile" /></RequireAuth>} />
        <Route path="/settings/preferences" element={<RequireAuth><SettingsPage section="preferences" /></RequireAuth>} />
        <Route path="/settings/language" element={<RequireAuth><SettingsPage section="language" /></RequireAuth>} />

        <Route path="/student" element={<RequireAuth><Navigate to="/app" replace /></RequireAuth>} />
        <Route path="/student/classes" element={<RequireAuth><StudentClassesPage /></RequireAuth>} />
        <Route path="/student/classes/:classId" element={<RequireAuth><RequireStudentClassAccess><StudentClassPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/join" element={<RequireAuth><RequireStudentClassAccess><StudentLiveJoinPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/live" element={<RequireAuth><RequireStudentClassAccess><StudentLiveStagePage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/assignments" element={<RequireAuth><Navigate to="/app" replace /></RequireAuth>} />
        <Route path="/student/assignments/:assignmentId" element={<RequireAuth><Navigate to="/app" replace /></RequireAuth>} />
        <Route path="/student/classes/:classId/resources" element={<RequireAuth><RequireStudentClassAccess><StudentClassResourcesPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/memory/:sessionId" element={<RequireAuth><RequireStudentClassAccess><ClassMemoryPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/notebook" element={<RequireAuth><RequireStudentClassAccess><ClassNotebookPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/resources/:resourceId" element={<RequireAuth><StudentResourcePage /></RequireAuth>} />
        <Route path="/student/downloads" element={<RequireAuth><Navigate to="/materials" replace /></RequireAuth>} />
        <Route path="/student/notifications" element={<RequireAuth><Navigate to="/notifications" replace /></RequireAuth>} />
        <Route path="/student/settings" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />
        <Route path="/student/settings/profile" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />
        <Route path="/student/settings/preferences" element={<RequireAuth><Navigate to="/settings/preferences" replace /></RequireAuth>} />
        <Route path="/student/settings/language" element={<RequireAuth><Navigate to="/settings/language" replace /></RequireAuth>} />

        <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

function App() {
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    let active = true
    // On a refresh, the existing Django cookie permits a class-list request
    // in parallel with /auth/me/. Apply it only after auth has verified identity.
    // Avoid an unhandled rejection if the classes request fails first.
    const cachedIdentity = getAuthSession()
    const classesRequest = cachedIdentity?.authSource === 'django'
      ? requestKakshya('/api/classes/').catch(() => null)
      : null

    hydrateAuthentication()
      .then((result) => (result.authenticated ? hydrateClassrooms(classesRequest) : null))
      .finally(() => {
        if (active) setAuthReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  if (!authReady) {
    return <LoadingWorkspace />
  }

  return <AppRoutes />
}

export default App
