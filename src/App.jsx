import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import TeacherHome from './pages/TeacherHome'
import ClassesPage from './pages/ClassesPage'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<TeacherHome />} />
        <Route path="/classes" element={<ClassesPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
