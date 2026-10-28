import { lazy, Suspense } from 'react'
import { BrowserRouter, useLocation } from 'react-router-dom'
import { SkeletonWorkspacePage } from './components/SkeletonLoaders'
import { isPublicStartupPath } from './lib/startupRoutes'

const PublicApp = lazy(() => import('./PublicApp'))
const PrivateApp = lazy(() => import('./PrivateApp'))

function AppContent() {
  const { pathname } = useLocation()
  // Public pages do not import the private workspace or wait for Django.
  return (
    <Suspense fallback={<SkeletonWorkspacePage label="Opening Kakshya…" />}>
      {isPublicStartupPath(pathname) ? <PublicApp /> : <PrivateApp />}
    </Suspense>
  )
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppContent />
    </BrowserRouter>
  )
}
