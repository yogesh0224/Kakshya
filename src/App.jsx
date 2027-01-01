import { cancelConfirmation } from './lib/feedback.js'
import './feedback.css'
import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { createBrowserRouter, RouterProvider, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import PublicLandingPage from './pages/PublicLandingPage'
const ForInstitutionsPage = lazy(() => import('./pages/ForInstitutionsPage'))
const InstitutionPage = lazy(() => import('./pages/InstitutionPage'))
const InstitutionTeacherWorkspacePage = lazy(() => import('./pages/InstitutionTeacherWorkspacePage'))
const IndependentBoardPage = lazy(() => import('./pages/IndependentBoardPage'))
const ClassBoardPage = lazy(() => import('./pages/ClassBoardPage'))
const ClassShiftApprovalPage = lazy(() => import('./pages/ClassShiftApprovalPage'))
const BoardPairApprovalPage = lazy(() => import('./pages/BoardPairApprovalPage'))
const InstitutionLessonReaderPage = lazy(() => import('./pages/InstitutionLessonReaderPage'))
import WorkspaceHome from './pages/WorkspaceHome'
const SharedMaterialsPage = lazy(() => import('./pages/SharedMaterialsPage'))
const TeachingAccessPage = lazy(() => import('./pages/TeachingAccessPage'))
const InstitutionRoutinePage = lazy(() => import('./pages/InstitutionRoutinePage'))
const PersonalRoutinePage = lazy(() => import('./pages/PersonalRoutinePage'))
const UnifiedClassesPage = lazy(() => import('./pages/UnifiedClassesPage'))
const CreateClassPage = lazy(() => import('./pages/CreateClassPage'))
const ClassOverviewPage = lazy(() => import('./pages/ClassOverviewPage'))
const ClassResourcesPage = lazy(() => import('./pages/ClassResourcesPage'))
const ClassCurriculumPage = lazy(() => import('./pages/ClassCurriculumPage'))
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
const RetiredAssignmentsPage = lazy(() => import('./pages/RetiredAssignmentsPage'))
const AdminOverviewPage = lazy(() => import('./pages/AdminOverviewPage'))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'))
const AdminBillingPage = lazy(() => import("./pages/AdminBillingPage"))
const AdminPlansPage = lazy(() => import('./pages/AdminPlansPage'))
const AdminClassesPage = lazy(() => import('./pages/AdminClassesPage'))
const AdminTeachingRequestsPage = lazy(() => import('./pages/AdminTeachingRequestsPage'))
const AdminSupportCasesPage = lazy(() => import('./pages/AdminSupportCasesPage'))
const AdminAuditPage = lazy(() => import('./pages/AdminAuditPage'))
const AdminAccountCreatePage = lazy(() => import('./pages/AdminAccountCreatePage'))
const AdminUserManagePage = lazy(() => import('./pages/AdminUserManagePage'))
const AdminSubscriptionsPage = lazy(() => import('./pages/AdminSubscriptionsPage'))
const AdminSubscriptionsLegacyPage = lazy(() => import('./pages/AdminSubscriptionsLegacyPage'))
const SupportPage = lazy(() => import('./pages/SupportPage'))
import { SkeletonWorkspacePage } from './components/SkeletonLoaders'
import { Loader2, WifiOff } from 'lucide-react'
import {
  AccountLoginPage,
  AccountRegisterPage,
  CheckEmailPage,
  VerifyEmailPage,
  ForgotPasswordPage,
  ManagedPasswordChangePage,
  ResetPasswordPage,
} from './pages/AuthPages'
import GoogleCallbackPage from './pages/GoogleCallbackPage'
import { GOOGLE_CALLBACK_PATH, googleCallbackFlow } from './lib/googleAuthFlow'
import { getAuthSession, getSessionHint } from './lib/localAuth'
import { hydrateAuthentication, requestKakshya } from './lib/authenticateApi'
import { getServerClasses, replaceServerClasses, upsertServerClass } from './lib/localClasses'
import { replaceServerMembershipsForUser } from './lib/localMemberships'
import { refreshClassroomDirectory } from './lib/classroomStartup'
import { useClassroomDirectory } from './lib/useClassroomDirectory'
import { resolveClassWorkspace } from './lib/classWorkspace'
import { classifyTeacherClassDetail, teacherClassAccessState } from './lib/teacherClassAccess'
import { classifyStudentClassDetail, studentClassAccessState } from './lib/studentClassAccess'
import { normalizeServerClass } from './lib/classroomsApi'
import StudentClassAccessMessage from './components/StudentClassAccessMessage'
import { getStudentClass } from './data/studentExperience'
import WorkspaceShell from './components/WorkspaceShell'
import RouteStatusPanel from './components/RouteStatusPanel'
import { canManageClass, canStudentAccessClass, getMembershipForUser, upsertServerMembership } from './lib/localMemberships'
import { canCreateClass, canEnterTeachingSession, canStartTeachingSession, hasTeachingAccess } from './lib/localTeachingAccess'

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    if (typeof performance !== 'undefined' && typeof performance.mark === 'function') {
      try {
        performance.mark('kakshya:route-open')
      } catch {
        // Safe fallback if performance marking is unavailable
      }
    }
  }, [pathname])

  return null
}

const InitialSessionPending = createContext(true)

function RequireAuth({ children }) {
  const pending = useContext(InitialSessionPending)
  const location = useLocation()
  const session = getAuthSession()

  // A valid HttpOnly cookie can outlive the local account hint. Preserve
  // the requested route until the initial session check has settled.
  if (!session && pending) return <LoadingWorkspace />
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

// UX routing only: Django independently enforces the managed teaching boundary.
function RequirePersonalLessonStart({ children }) {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  return item?.serverBacked && item.organizationId
    ? <Navigate to={'/institution-workspace/' + encodeURIComponent(item.organizationId)} replace />
    : children
}

function RequireActiveTeachingSession({ children }) {
  const { classId } = useParams()
  const session = getAuthSession()

  if (!session) return <Navigate to="/auth/login" replace />
  if (!canEnterTeachingSession(session.userId, classId)) return <Navigate to={'/classes/' + classId + '/start'} replace />

  return children
}

function TeacherClassAccessMessage({ state, error = '', onRetry }) {
  const details = {
    loading: ['Checking class access', 'Loading your latest teaching classes…'],
    missing: ['Class not found', 'This class link is outdated, incorrect or refers to a deleted class.'],
    denied: ['Class access denied', 'This class is not available to your current teaching account.'],
    archived: ['Class archived', 'This class is archived and is not available as an active teaching workspace.'],
    paused: ['Class temporarily paused', 'Teaching actions are unavailable while this class is paused.'],
    unavailable: ['Could not verify class access', error || 'Kakshya cannot reach the classroom service. Your class access has not been verified.'],
  }
  const [title, description] = details[state] || details.unavailable
  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <RouteStatusPanel
          state={state} title={title} description={description}
          onRetry={['unavailable', 'missing', 'denied'].includes(state) ? onRetry : undefined}
          retryLabel="Retry class access"
          backTo="/classes" backLabel="Back to classes"
        />
      </main>
    </WorkspaceShell>
  )
}

function RequireTeachingClassAccess({ children }) {
  const { classId } = useParams()
  const session = getAuthSession()
  const directory = useClassroomDirectory()
  const [probe, setProbe] = useState({ key: '', status: 'idle' })
  const isDjango = session?.authSource === 'django'
  const canManage = Boolean(session?.userId && canManageClass(session.userId, classId))
  const classItem = resolveClassWorkspace(classId)
  const key = String(session?.userId || '') + ':' + classId

  useEffect(() => {
    if (isDjango && directory.status === 'idle') void refreshClassroomDirectory()
  }, [isDjango, directory.status])

  useEffect(() => {
    if (!isDjango || canManage || directory.status !== 'ready' || directory.userId !== session.userId) {
      return undefined
    }
    let active = true
    setProbe({ key, status: 'loading' })
    requestKakshya('/api/classes/' + encodeURIComponent(classId) + '/', { timeoutMs: 12000 })
      .then(({ response, payload }) => {
        if (!active || getAuthSession()?.userId !== session.userId) return
        let status = classifyTeacherClassDetail(response, payload, classId)
        if (status === 'ready') {
          // A successful Django detail check may be newer than an already
          // completed directory response. Reconcile only the exact class and
          // its current teacher membership; never trust browser fixtures.
          const verifiedClass = normalizeServerClass(payload)
          if (!verifiedClass || verifiedClass.membershipRole === 'student') {
            status = 'unavailable'
          } else {
            upsertServerClass(verifiedClass)
            upsertServerMembership({
              classId: verifiedClass.id,
              currentUserId: session.userId,
              isCreator: Boolean(payload.is_creator),
              membership: {
                id: 'server-current-' + verifiedClass.id + '-' + session.userId,
                user_id: session.userId,
                name: session.name || '',
                role: 'teacher',
                status: 'active',
              },
            })
          }
        }
        setProbe({ key, status })
      })
      .catch(() => { if (active) setProbe({ key, status: 'unavailable' }) })
    return () => { active = false }
  }, [isDjango, canManage, directory.status, directory.userId, session?.userId, classId, key])

  if (!session) return <Navigate to="/auth/login" replace />
  const status = teacherClassAccessState({
    isDjango, directoryStatus: directory.status,
    directoryUserId: directory.userId, sessionUserId: session.userId,
    canManage, classFound: Boolean(classItem),
    operationalStatus: classItem?.operationalStatus || '',
    probeStatus: probe.key === key ? probe.status : 'idle',
  })
  if (status !== 'ready') {
    return <TeacherClassAccessMessage state={status} error={directory.error}
      onRetry={() => { setProbe({ key: '', status: 'idle' }); void refreshClassroomDirectory() }} />
  }
  return children
}

function PublicAuthRoute({ children }) {
  const session = getAuthSession()
  if (session) return <Navigate to="/app" replace />
  return children
}

function RequireStudentClassAccess({ children }) {
  const { classId } = useParams()
  const session = getAuthSession()
  const directory = useClassroomDirectory()
  const [probe, setProbe] = useState({ key: '', status: 'idle' })
  const isDjango = session?.authSource === 'django'
  const userId = session?.userId || ''
  const key = userId + ':' + classId

  // Browser-local demo membership is never an authorization source for a
  // Django route. Require a server membership AND a server class from the
  // directory already verified for this account (or the scoped detail probe).
  const serverClass = isDjango
    ? getServerClasses().find((item) => item.id === classId && item.membershipRole === 'student')
    : null
  const membership = isDjango ? getMembershipForUser(classId, userId) : null
  const canLearn = isDjango
    ? Boolean(serverClass && membership?.source === 'server' &&
        membership.role === 'student' && membership.status !== 'paused')
    : Boolean(userId && canStudentAccessClass(userId, classId))
  const classItem = getStudentClass(classId)
  const classFound = isDjango ? Boolean(classItem?.serverBacked) : Boolean(classItem)

  useEffect(() => {
    if (isDjango && (directory.status === 'idle' || directory.userId !== userId)) {
      void refreshClassroomDirectory()
    }
  }, [isDjango, directory.status, directory.userId, userId])

  useEffect(() => {
    if (!isDjango || directory.status !== 'ready' || directory.userId !== userId ||
        (canLearn && classFound)) return undefined

    // A teacher may enroll a learner AFTER the learner's class list was
    // fetched. Probe the precise Django class instead of permanently treating
    // a missing list entry as an unavailable/forbidden route.
    let active = true
    setProbe({ key, status: 'loading' })
    requestKakshya('/api/classes/' + encodeURIComponent(classId) + '/', { timeoutMs: 12000 })
      .then(({ response, payload }) => {
        if (!active || getAuthSession()?.userId !== userId) return
        let status = classifyStudentClassDetail(response, payload, classId)
        if (status === 'ready') {
          const verifiedClass = normalizeServerClass(payload)
          if (!verifiedClass) {
            status = 'unavailable'
          } else {
            // This response was authorized by Django for THIS signed-in
            // learner. Reconcile the local projections so the reader, navbar,
            // and other student routes all see the same confirmed enrollment.
            upsertServerClass(verifiedClass)
            upsertServerMembership({
              classId: verifiedClass.id,
              currentUserId: userId,
              membership: {
                id: 'server-current-' + verifiedClass.id + '-' + userId,
                user_id: userId,
                name: getAuthSession()?.name || '',
                role: 'student',
                status: 'active',
              },
            })
          }
        }
        setProbe({ key, status })
      })
      .catch(() => {
        if (active && getAuthSession()?.userId === userId) {
          setProbe({ key, status: 'unavailable' })
        }
      })
    return () => { active = false }
  }, [isDjango, directory.status, directory.userId, userId, canLearn, classFound, classId, key])

  if (!session) return <Navigate to="/auth/login" replace />
  const status = studentClassAccessState({
    isDjango,
    directoryStatus: directory.status,
    directoryUserId: directory.userId,
    sessionUserId: userId,
    canLearn, classFound,
    operationalStatus: isDjango ? serverClass?.operationalStatus || '' : classItem?.operationalStatus || '',
    probeStatus: probe.key === key ? probe.status : 'idle',
  })
  if (status !== 'ready') {
    return <StudentClassAccessMessage state={status} error={directory.error}
      canRetry={isDjango}
      onRetry={() => {
        setProbe({ key: '', status: 'idle' })
        void refreshClassroomDirectory()
      }} />
  }
  return children
}

function LoadingWorkspace() {
  return <SkeletonWorkspacePage label="Loading your classroom workspace…" />
}

const AuthRevisionContext = createContext(0)

// Keep every existing route and auth wrapper in the descendant Routes tree.
// A single data-router root supplies supported navigation blocking without
// rewriting the route definitions or introducing route loaders.
function AppRouteContent() {
  useContext(AuthRevisionContext)
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<LoadingWorkspace />}>
        <Routes>
        <Route path="/auth" element={<PublicAuthRoute><Navigate to="/auth/login" replace /></PublicAuthRoute>} />
        <Route path="/auth/login" element={<PublicAuthRoute><AccountLoginPage /></PublicAuthRoute>} />
        <Route path="/auth/register" element={<PublicAuthRoute><AccountRegisterPage /></PublicAuthRoute>} />
        <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
        <Route path="/auth/check-email" element={<PublicAuthRoute><CheckEmailPage /></PublicAuthRoute>} />
        <Route path="/auth/verify-email" element={<VerifyEmailPage />} />
        <Route path="/auth/teacher/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/teacher/register" element={<Navigate to="/auth/register" replace />} />
        <Route path="/auth/student/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/forgot-password" element={<PublicAuthRoute><ForgotPasswordPage /></PublicAuthRoute>} />
        <Route path="/auth/reset-password" element={<PublicAuthRoute><ResetPasswordPage /></PublicAuthRoute>} />
        <Route path="/auth/change-password" element={<RequireAuth><ManagedPasswordChangePage /></RequireAuth>} />

        <Route path="/board" element={<IndependentBoardPage />} />
        <Route path="/classroom" element={<ClassBoardPage />} />
        <Route path="/classroom/activate" element={<RequireAuth><ClassShiftApprovalPage /></RequireAuth>} />
        <Route path="/classroom/pair" element={<RequireAuth><BoardPairApprovalPage /></RequireAuth>} />
        <Route path="/join" element={<JoinClassPage />} />
        <Route path="/join/:code" element={<JoinClassPage />} />

        <Route path="/" element={<PublicLandingPage />} />
        <Route path="/for-institutions" element={<ForInstitutionsPage />} />
        <Route path="/staff-console-9f3c2a71" element={<RequireAuth><RequireAdmin><AdminOverviewPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/users" element={<RequireAuth><RequireAdmin><AdminUsersPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/users/new" element={<RequireAuth><RequireAdmin><AdminAccountCreatePage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/users/:userId" element={<RequireAuth><RequireAdmin><AdminUserManagePage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/subscriptions" element={<RequireAuth><RequireAdmin><AdminSubscriptionsPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/subscriptions/legacy" element={<RequireAuth><RequireAdmin><AdminSubscriptionsLegacyPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/teaching" element={<RequireAuth><RequireAdmin><AdminTeachingRequestsPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/support" element={<RequireAuth><RequireAdmin><AdminSupportCasesPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/audit" element={<RequireAuth><RequireAdmin><AdminAuditPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/classes" element={<RequireAuth><RequireAdmin><AdminClassesPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/billing" element={<RequireAuth><RequireAdmin><AdminBillingPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/plans" element={<RequireAuth><RequireAdmin><AdminPlansPage /></RequireAdmin></RequireAuth>} />
        <Route path="/staff-console-9f3c2a71/classes/plans" element={<RequireAuth><RequireAdmin><Navigate replace to="/staff-console-9f3c2a71/plans" /></RequireAdmin></RequireAuth>} />

        <Route path="/app" element={<RequireAuth><WorkspaceHome /></RequireAuth>} />
        <Route path="/institutions" element={<RequireAuth><InstitutionPage /></RequireAuth>} />
        <Route path="/institution-workspace/:orgId" element={<RequireAuth><InstitutionTeacherWorkspacePage /></RequireAuth>} />
        <Route path="/institutions/:orgId/memories/:memoryId/read" element={<RequireAuth><InstitutionLessonReaderPage /></RequireAuth>} />
        <Route path="/materials" element={<RequireAuth><SharedMaterialsPage /></RequireAuth>} />
        <Route path="/teach" element={<RequireAuth><TeachingAccessPage /></RequireAuth>} />
        <Route path="/institution-routine" element={<RequireAuth><InstitutionRoutinePage /></RequireAuth>} />
        <Route path="/my-routine" element={<RequireAuth><RequireTeachingEntitlement><PersonalRoutinePage /></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes" element={<RequireAuth><UnifiedClassesPage /></RequireAuth>} />
        <Route path="/teaching/classes" element={<RequireAuth><Navigate to="/classes" replace /></RequireAuth>} />
        <Route path="/classes/new" element={<RequireAuth><RequireClassCreationAccess><CreateClassPage /></RequireClassCreationAccess></RequireAuth>} />
        <Route path="/classes/:classId" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassOverviewPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/resources" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassResourcesPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/curriculum" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassCurriculumPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/memories" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassNotebookPage audience="teacher" /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/students" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassStudentsPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/assignments" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><RetiredAssignmentsPage audience="teacher" /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/library" element={<RequireAuth><RequireTeachingEntitlement><LibraryPage /></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/start" element={<RequireAuth><RequireLiveTeachingStartAccess><RequireTeachingClassAccess><RequirePersonalLessonStart><LivePreflightPage /></RequirePersonalLessonStart></RequireTeachingClassAccess></RequireLiveTeachingStartAccess></RequireAuth>} />
        <Route path="/classes/:classId/live" element={<RequireAuth><RequireActiveTeachingSession><RequireTeachingClassAccess><RequirePersonalLessonStart><LiveTeachingPage /></RequirePersonalLessonStart></RequireTeachingClassAccess></RequireActiveTeachingSession></RequireAuth>} />
        <Route path="/classes/:classId/live/summary" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><SessionSummaryPage /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/classes/:classId/memory/:sessionId" element={<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassMemoryPage audience="teacher" /></RequireTeachingClassAccess></RequireTeachingEntitlement></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="/support" element={<RequireAuth><SupportPage /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />
        <Route path="/settings/profile" element={<RequireAuth><SettingsPage section="profile" /></RequireAuth>} />
        <Route path="/settings/security" element={<RequireAuth><SettingsPage section="security" /></RequireAuth>} />
        <Route path="/settings/preferences" element={<RequireAuth><SettingsPage section="preferences" /></RequireAuth>} />
        <Route path="/settings/language" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />

        <Route path="/student" element={<RequireAuth><Navigate to="/app" replace /></RequireAuth>} />
        <Route path="/student/classes" element={<RequireAuth><StudentClassesPage /></RequireAuth>} />
        <Route path="/student/classes/:classId" element={<RequireAuth><RequireStudentClassAccess><StudentClassPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/join" element={<RequireAuth><RequireStudentClassAccess><StudentLiveJoinPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/live" element={<RequireAuth><RequireStudentClassAccess><StudentLiveStagePage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/assignments" element={<RequireAuth><RetiredAssignmentsPage audience="student" /></RequireAuth>} />
        <Route path="/student/assignments/:assignmentId" element={<RequireAuth><RetiredAssignmentsPage audience="student" /></RequireAuth>} />
        <Route path="/student/classes/:classId/resources" element={<RequireAuth><RequireStudentClassAccess><StudentClassResourcesPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/memory/:sessionId" element={<RequireAuth><RequireStudentClassAccess><ClassMemoryPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/classes/:classId/notebook" element={<RequireAuth><RequireStudentClassAccess><ClassNotebookPage /></RequireStudentClassAccess></RequireAuth>} />
        <Route path="/student/resources/:resourceId" element={<RequireAuth><StudentResourcePage /></RequireAuth>} />
        <Route path="/student/downloads" element={<RequireAuth><Navigate to="/materials" replace /></RequireAuth>} />
        <Route path="/student/notifications" element={<RequireAuth><Navigate to="/notifications" replace /></RequireAuth>} />
        <Route path="/student/settings" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />
        <Route path="/student/settings/profile" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />
        <Route path="/student/settings/preferences" element={<RequireAuth><Navigate to="/settings/preferences" replace /></RequireAuth>} />
        <Route path="/student/settings/language" element={<RequireAuth><Navigate to="/settings/profile" replace /></RequireAuth>} />

        <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  )
}

// Strip provider callback secrets before React Router captures the location.
googleCallbackFlow.capture(window)

const appRouter = createBrowserRouter(
  [{ path: '*', element: <AppRouteContent /> }],
)

let feedbackLocation = appRouter.state.location
appRouter.subscribe(({ location }) => {
  if (location !== feedbackLocation) cancelConfirmation()
  feedbackLocation = location
})

function AppRoutes({ authSessionRevision }) {
  return <AuthRevisionContext.Provider value={authSessionRevision}>
    <RouterProvider router={appRouter} />
  </AuthRevisionContext.Provider>
}

function App() {
  const [sessionPending, setSessionPending] = useState(true)
  const [authReady, setAuthReady] = useState(() => !getSessionHint() && window.location.pathname !== GOOGLE_CALLBACK_PATH)
  const [authUnavailable, setAuthUnavailable] = useState(false)
  const [authAttempt, setAuthAttempt] = useState(0)
  const [retrying, setRetrying] = useState(false)
  const [authSessionRevision, setAuthSessionRevision] = useState(0)

  useEffect(() => {
    const handleAuthChange = () => setAuthSessionRevision((revision) => revision + 1)
    window.addEventListener('kakshya:auth-changed', handleAuthChange)
    return () => window.removeEventListener('kakshya:auth-changed', handleAuthChange)
  }, [])

  // Auto-retry connection every 3 seconds if Django is restarting or momentarily offline
  useEffect(() => {
    if (!authUnavailable) return undefined
    const interval = setInterval(() => {
      setAuthAttempt((count) => count + 1)
    }, 3000)
    return () => clearInterval(interval)
  }, [authUnavailable])

  useEffect(() => {
    let active = true
    setAuthUnavailable(false)
    // Start fetching the classes while verifying the cookie, but never
    // present private cached classes until /auth/me confirmed identity.
    const cachedIdentity = getSessionHint()
    // Guests render immediately; any cookie-based session check continues in the background.
    const googleCallbackRoute = window.location.pathname === GOOGLE_CALLBACK_PATH
    if (googleCallbackRoute) setAuthReady(false)
    else setAuthReady(!cachedIdentity)
    const classesRequest = cachedIdentity?.authSource === 'django'
      ? requestKakshya('/api/classes/', { timeoutMs: 15000 }).catch(() => ({
          response: { ok: false, status: 0 },
          payload: { detail: 'Kakshya could not reach your classrooms. Please retry.' },
        }))
      : null

    hydrateAuthentication()
      .then((result) => {
        if (!active) return
        setSessionPending(false)
        setRetrying(false)
        // A superseded /me result cannot authorize the parallel old classes read.
        if (result.superseded) {
          // StrictMode can discard the first effect after its /me publishes
          // identity. The surviving effect must still load the directory.
          // Never reuse its old parallel request across an auth revision.
          const current = getAuthSession()
          if (current?.authSource === 'django' && !current.mustChangePassword) {
            void refreshClassroomDirectory()
          }
          setAuthReady(true)
          return
        }
        if (result.unavailable) {
          if (cachedIdentity) setAuthUnavailable(true)
          else if (googleCallbackRoute) setAuthReady(true)
          return
        }
        if (result.authenticated) {
          if (cachedIdentity?.userId && cachedIdentity.userId !== result.session.userId) {
            // Avoid showing account A's cached class names under account B.
            replaceServerClasses([])
            replaceServerMembershipsForUser({
              userId: cachedIdentity.userId, classrooms: [],
            })
          }
          // Do not block the entire router waiting for /api/classes/.
          // Cached records (for this verified identity) can paint immediately.
          if (!result.session.mustChangePassword) {
            void refreshClassroomDirectory(
              cachedIdentity?.userId === result.session.userId ? classesRequest : null,
            )
          }
        }
        setAuthReady(true)
      })
      .catch(() => {
        if (active) {
          setSessionPending(false)
          setRetrying(false)
          if (cachedIdentity) setAuthUnavailable(true)
          else if (googleCallbackRoute) setAuthReady(true)
        }
      })
    return () => { active = false }
  }, [authAttempt])

  function handleManualRetry() {
    setRetrying(true)
    setAuthAttempt((count) => count + 1)
  }

  // The shared-board class login is deliberately NOT a personal Django
  // account route. A stale teacher session hint must not block this screen.
  const classBoardRoute = window.location.pathname === '/classroom' || window.location.pathname === '/board'
  if (authUnavailable && !classBoardRoute) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
        <div role="alert" className="w-full max-w-[460px] rounded-2xl border border-line bg-white p-7 text-center shadow-[0_12px_40px_rgba(16,24,40,0.08)]">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-danger-soft text-danger">
            <WifiOff size={22} strokeWidth={2} aria-hidden="true" />
          </div>
          <h1 className="text-[18px] font-semibold text-ink">Kakshya could not verify your session</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Check that Django is running. Your local classroom data has not been cleared.
            For security, keep this device attended until Kakshya reconnects and you can sign out.
          </p>
          <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-brand">
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
            <span>Auto-reconnecting to classroom service…</span>
          </div>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={handleManualRetry}
              disabled={retrying}
              className="focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white hover:bg-brand-strong disabled:opacity-75"
            >
              {retrying ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Connecting…</span>
                </>
              ) : (
                'Retry connection'
              )}
            </button>

          </div>
        </div>
      </div>
    )
  }
  if (!authReady && !classBoardRoute) return <LoadingWorkspace />
  return (
    <InitialSessionPending.Provider value={sessionPending}>
      <AppRoutes authSessionRevision={authSessionRevision} />
    </InitialSessionPending.Provider>
  )
}

export default App
