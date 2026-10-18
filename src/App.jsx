import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import PublicLandingPage from './pages/PublicLandingPage'
import WorkspaceHome from './pages/WorkspaceHome'
import SharedMaterialsPage from './pages/SharedMaterialsPage'
import TeachingAccessPage from './pages/TeachingAccessPage'
import UnifiedClassesPage from './pages/UnifiedClassesPage'
import CreateClassPage from './pages/CreateClassPage'
import ClassOverviewPage from './pages/ClassOverviewPage'
import ClassResourcesPage from './pages/ClassResourcesPage'
import ClassStudentsPage from './pages/ClassStudentsPage'
import LibraryPage from './pages/LibraryPage'
import LivePreflightPage from './pages/LivePreflightPage'
import LiveTeachingPage from './pages/LiveTeachingPage'
import SessionSummaryPage from './pages/SessionSummaryPage'
import StudentClassesPage from './pages/StudentClassesPage'
import StudentClassPage from './pages/StudentClassPage'
import StudentLiveJoinPage from './pages/StudentLiveJoinPage'
import StudentLiveStagePage from './pages/StudentLiveStagePage'
import StudentClassResourcesPage from './pages/StudentClassResourcesPage'
import ClassMemoryPage from './pages/ClassMemoryPage'
import ClassNotebookPage from './pages/ClassNotebookPage'
import StudentResourcePage from './pages/StudentResourcePage'
import NotificationsPage from './pages/NotificationsPage'
import SettingsPage from './pages/SettingsPage'
import JoinClassPage from './pages/JoinClassPage'
import NotFoundPage from './pages/NotFoundPage'
import AdminOverviewPage from './pages/AdminOverviewPage'
import AdminUsersPage from './pages/AdminUsersPage'
import AdminClassesPage from './pages/AdminClassesPage'
import AdminTeachingRequestsPage from './pages/AdminTeachingRequestsPage'
import AdminSupportCasesPage from './pages/AdminSupportCasesPage'
import AdminAuditPage from './pages/AdminAuditPage'
import AdminAccountCreatePage from './pages/AdminAccountCreatePage'
import AdminUserManagePage from './pages/AdminUserManagePage'
import AdminSubscriptionsPage from './pages/AdminSubscriptionsPage'
import SupportPage from './pages/SupportPage'
import {
  AccountLoginPage,
  AccountRegisterPage,
  ForgotPasswordPage,
  ManagedPasswordChangePage,
  ResetPasswordPage,
} from './pages/AuthPages'
import { getAuthSession } from './lib/localAuth'
import { hydrateAuthentication } from './lib/authenticateApi'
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

function AppRoutes() {
  return (
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <ScrollToTop />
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
    </BrowserRouter>
  )
}

function App() {
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => {
    let active = true
    hydrateAuthentication()
      .then((result) => (result.authenticated ? hydrateClassrooms() : null))
      .finally(() => {
        if (active) setAuthReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  if (!authReady) {
    return <div className="min-h-screen bg-[#F8FAFD]" aria-label="Loading Kakshya" />
  }

  return <AppRoutes />
}

export default App
