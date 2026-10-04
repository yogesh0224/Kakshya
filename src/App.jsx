import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import TeacherHome from './pages/TeacherHome'
import ClassesPage from './pages/ClassesPage'
import CreateClassPage from './pages/CreateClassPage'
import ClassOverviewPage from './pages/ClassOverviewPage'
import ClassResourcesPage from './pages/ClassResourcesPage'
import ClassStudentsPage from './pages/ClassStudentsPage'
import LibraryPage from './pages/LibraryPage'
import LivePreflightPage from './pages/LivePreflightPage'
import LiveTeachingPage from './pages/LiveTeachingPage'
import SessionSummaryPage from './pages/SessionSummaryPage'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<TeacherHome />} />
        <Route path="/classes" element={<ClassesPage />} />
        <Route path="/classes/new" element={<CreateClassPage />} />
        <Route path="/classes/:classId" element={<ClassOverviewPage />} />
        <Route path="/classes/:classId/resources" element={<ClassResourcesPage />} />
        <Route path="/classes/:classId/students" element={<ClassStudentsPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/classes/:classId/start" element={<LivePreflightPage />} />
        <Route path="/classes/:classId/live" element={<LiveTeachingPage />} />
        <Route path="/classes/:classId/live/summary" element={<SessionSummaryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
