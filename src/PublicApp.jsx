import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { SkeletonWorkspacePage } from './components/SkeletonLoaders'
import { getAuthSession } from './lib/localAuth'

const PublicLandingPage = lazy(() => import('./pages/PublicLandingPage'))
const AccountLoginPage = lazy(() =>
  import('./pages/AuthPages').then(({ AccountLoginPage }) => ({ default: AccountLoginPage })),
)
const AccountRegisterPage = lazy(() =>
  import('./pages/AuthPages').then(({ AccountRegisterPage }) => ({ default: AccountRegisterPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('./pages/AuthPages').then(({ ForgotPasswordPage }) => ({ default: ForgotPasswordPage })),
)
const ResetPasswordPage = lazy(() =>
  import('./pages/AuthPages').then(({ ResetPasswordPage }) => ({ default: ResetPasswordPage })),
)

function PublicAuthRoute({ children }) {
  const session = getAuthSession()
  if (session) return <Navigate to="/app" replace />
  return children
}

export default function PublicApp() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    try {
      performance.mark('kakshya:route-open')
    } catch {
      // Optional browser Performance API.
    }
  }, [pathname])

  return (
    <Suspense fallback={<SkeletonWorkspacePage label="Opening Kakshya…" />}>
      <Routes>
        <Route path="/" element={<PublicLandingPage />} />
        <Route path="/auth" element={<PublicAuthRoute><Navigate to="/auth/login" replace /></PublicAuthRoute>} />
        <Route path="/auth/login" element={<PublicAuthRoute><AccountLoginPage /></PublicAuthRoute>} />
        <Route path="/auth/register" element={<PublicAuthRoute><AccountRegisterPage /></PublicAuthRoute>} />
        <Route path="/auth/teacher/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/teacher/register" element={<Navigate to="/auth/register" replace />} />
        <Route path="/auth/student/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/forgot-password" element={<PublicAuthRoute><ForgotPasswordPage /></PublicAuthRoute>} />
        <Route path="/auth/reset-password" element={<PublicAuthRoute><ResetPasswordPage /></PublicAuthRoute>} />
      </Routes>
    </Suspense>
  )
}
