import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import PublicLandingPage from './pages/PublicLandingPage'
import WorkspaceHome from './pages/WorkspaceHome'
import ClassesPage from './pages/ClassesPage'
import CreateClassPage from './pages/CreateClassPage'
import ClassOverviewPage from './pages/ClassOverviewPage'
import ClassResourcesPage from './pages/ClassResourcesPage'
import ClassStudentsPage from './pages/ClassStudentsPage'
import ClassAssignmentsPage from './pages/ClassAssignmentsPage'
import LibraryPage from './pages/LibraryPage'
import LivePreflightPage from './pages/LivePreflightPage'
import LiveTeachingPage from './pages/LiveTeachingPage'
import SessionSummaryPage from './pages/SessionSummaryPage'
import StudentClassesPage from './pages/StudentClassesPage'
import StudentClassPage from './pages/StudentClassPage'
import StudentLiveJoinPage from './pages/StudentLiveJoinPage'
import StudentLiveStagePage from './pages/StudentLiveStagePage'
import StudentAssignmentsPage from './pages/StudentAssignmentsPage'
import StudentAssignmentSubmissionPage from './pages/StudentAssignmentSubmissionPage'
import StudentClassResourcesPage from './pages/StudentClassResourcesPage'
import StudentResourcePage from './pages/StudentResourcePage'
import StudentDownloadsPage from './pages/StudentDownloadsPage'
import NotificationsPage from './pages/NotificationsPage'
import SettingsPage from './pages/SettingsPage'
import JoinClassPage from './pages/JoinClassPage'
import {
  AccountLoginPage,
  AccountRegisterPage,
  AuthEntryPage,
  ForgotPasswordPage,
  ResetPasswordPage,
} from './pages/AuthPages'
import { getAuthSession } from './lib/localAuth'
import { getClassRole } from './lib/localMemberships'

function RequireAuth({ children }) {
  const location = useLocation()
  const session = getAuthSession()

  if (!session) {
    return (
      <Navigate
        to="/auth/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    )
  }

  return children
}

function RequireClassRole({ allowed, children }) {
  const { classId } = useParams()
  const location = useLocation()
  const session = getAuthSession()

  if (!session) {
    return (
      <Navigate
        to="/auth/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    )
  }

  const role = getClassRole(session.userId, classId)
  if (!allowed.includes(role)) {
    return <Navigate to="/app" replace />
  }

  return children
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/auth" element={<AuthEntryPage />} />
        <Route path="/auth/login" element={<AccountLoginPage />} />
        <Route path="/auth/register" element={<AccountRegisterPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

        {/* Legacy URLs now converge on one account flow. */}
        <Route path="/auth/teacher/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/student/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/teacher/register" element={<Navigate to="/auth/register" replace />} />

        <Route path="/join" element={<JoinClassPage />} />
        <Route path="/join/:code" element={<JoinClassPage />} />

        <Route path="/" element={<PublicLandingPage />} />

        <Route path="/app" element={<RequireAuth><WorkspaceHome /></RequireAuth>} />

        <Route path="/classes" element={<RequireAuth><ClassesPage /></RequireAuth>} />
        <Route path="/classes/new" element={<RequireAuth><CreateClassPage /></RequireAuth>} />
        <Route
          path="/classes/:classId"
          element={
            <RequireClassRole allowed={['owner', 'teacher']}>
              <ClassOverviewPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/classes/:classId/resources"
          element={
            <RequireClassRole allowed={['owner', 'teacher']}>
              <ClassResourcesPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/classes/:classId/students"
          element={
            <RequireClassRole allowed={['owner', 'teacher']}>
              <ClassStudentsPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/classes/:classId/assignments"
          element={
            <RequireClassRole allowed={['owner', 'teacher']}>
              <ClassAssignmentsPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/classes/:classId/start"
          element={
            <RequireClassRole allowed={['owner', 'teacher']}>
              <LivePreflightPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/classes/:classId/live"
          element={
            <RequireClassRole allowed={['owner', 'teacher']}>
              <LiveTeachingPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/classes/:classId/live/summary"
          element={
            <RequireClassRole allowed={['owner', 'teacher']}>
              <SessionSummaryPage />
            </RequireClassRole>
          }
        />

        <Route path="/library" element={<RequireAuth><LibraryPage /></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><NotificationsPage role="teacher" /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />
        <Route path="/settings/profile" element={<RequireAuth><SettingsPage role="account" section="profile" /></RequireAuth>} />
        <Route path="/settings/preferences" element={<RequireAuth><SettingsPage role="account" section="preferences" /></RequireAuth>} />
        <Route path="/settings/language" element={<RequireAuth><SettingsPage role="account" section="language" /></RequireAuth>} />

        <Route path="/student" element={<Navigate to="/app" replace />} />
        <Route path="/student/classes" element={<RequireAuth><StudentClassesPage /></RequireAuth>} />
        <Route
          path="/student/classes/:classId"
          element={
            <RequireClassRole allowed={['student']}>
              <StudentClassPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/student/classes/:classId/join"
          element={
            <RequireClassRole allowed={['student']}>
              <StudentLiveJoinPage />
            </RequireClassRole>
          }
        />
        <Route
          path="/student/classes/:classId/live"
          element={
            <RequireClassRole allowed={['student']}>
              <StudentLiveStagePage />
            </RequireClassRole>
          }
        />
        <Route
          path="/student/classes/:classId/resources"
          element={
            <RequireClassRole allowed={['student']}>
              <StudentClassResourcesPage />
            </RequireClassRole>
          }
        />

        <Route path="/student/assignments" element={<RequireAuth><StudentAssignmentsPage /></RequireAuth>} />
        <Route path="/student/assignments/:assignmentId" element={<RequireAuth><StudentAssignmentSubmissionPage /></RequireAuth>} />
        <Route path="/student/resources/:resourceId" element={<RequireAuth><StudentResourcePage /></RequireAuth>} />
        <Route path="/student/downloads" element={<RequireAuth><StudentDownloadsPage /></RequireAuth>} />
        <Route path="/student/notifications" element={<Navigate to="/notifications" replace />} />
        <Route path="/student/settings/*" element={<Navigate to="/settings/profile" replace />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
