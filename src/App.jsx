import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import TeacherHome from './pages/TeacherHome'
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
import StudentHome from './pages/StudentHome'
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

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/join" element={<JoinClassPage />} />
        <Route path="/join/:code" element={<JoinClassPage />} />
        <Route path="/" element={<TeacherHome />} />
        <Route path="/classes" element={<ClassesPage />} />
        <Route path="/classes/new" element={<CreateClassPage />} />
        <Route path="/classes/:classId" element={<ClassOverviewPage />} />
        <Route path="/classes/:classId/resources" element={<ClassResourcesPage />} />
        <Route path="/classes/:classId/students" element={<ClassStudentsPage />} />
        <Route path="/classes/:classId/assignments" element={<ClassAssignmentsPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/classes/:classId/start" element={<LivePreflightPage />} />
        <Route path="/classes/:classId/live" element={<LiveTeachingPage />} />
        <Route path="/classes/:classId/live/summary" element={<SessionSummaryPage />} />
        <Route path="/student" element={<StudentHome />} />
        <Route path="/student/classes" element={<StudentClassesPage />} />
        <Route path="/student/classes/:classId" element={<StudentClassPage />} />
        <Route path="/student/classes/:classId/join" element={<StudentLiveJoinPage />} />
        <Route path="/student/classes/:classId/live" element={<StudentLiveStagePage />} />
        <Route path="/student/assignments" element={<StudentAssignmentsPage />} />
        <Route path="/student/assignments/:assignmentId" element={<StudentAssignmentSubmissionPage />} />
        <Route path="/student/classes/:classId/resources" element={<StudentClassResourcesPage />} />
        <Route path="/student/resources/:resourceId" element={<StudentResourcePage />} />
        <Route path="/student/downloads" element={<StudentDownloadsPage />} />
        <Route path="/notifications" element={<NotificationsPage role="teacher" />} />
        <Route path="/settings" element={<Navigate to="/settings/profile" replace />} />
        <Route path="/settings/profile" element={<SettingsPage role="teacher" section="profile" />} />
        <Route path="/settings/preferences" element={<SettingsPage role="teacher" section="preferences" />} />
        <Route path="/settings/language" element={<SettingsPage role="teacher" section="language" />} />
        <Route path="/student/notifications" element={<NotificationsPage role="student" />} />
        <Route path="/student/settings" element={<Navigate to="/student/settings/profile" replace />} />
        <Route path="/student/settings/profile" element={<SettingsPage role="student" section="profile" />} />
        <Route path="/student/settings/preferences" element={<SettingsPage role="student" section="preferences" />} />
        <Route path="/student/settings/language" element={<SettingsPage role="student" section="language" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
