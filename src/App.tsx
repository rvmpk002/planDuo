import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom'
import { useAuth } from './features/auth/auth-context'
import { AuthPage } from './features/auth/AuthPage'
import { LandingPage } from './app/LandingPage'
import { OnboardingPage } from './features/auth/OnboardingPage'
import { AppWorkspace, DemoEntry } from './features/workspace/Workspace'
import { InviteAcceptancePage } from './features/household/HouseholdPages'

function ProtectedWorkspace() {
  const { user, configured } = useAuth()
  const demoMode = sessionStorage.getItem('planduo.demo.enabled') === 'true'
  return demoMode || (configured && user)
    ? <AppWorkspace demoMode={demoMode} />
    : <Navigate to="/auth" replace />
}

function AuthRoute() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const nextPath = searchParams.get('next')
  const safeNextPath = nextPath && /^\/invite\/[a-f0-9]{64}$/.test(nextPath) ? nextPath : '/onboarding'
  return user ? <Navigate to={safeNextPath} replace /> : <AuthPage />
}

export default function App() {
  const { user, loading } = useAuth()

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-sand-50" aria-busy="true">Cargando...</main>
  }

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/demo" element={<DemoEntry />} />
      <Route path="/auth" element={<AuthRoute />} />
      <Route path="/onboarding" element={user ? <OnboardingPage /> : <Navigate to="/auth" replace />} />
      <Route path="/invite/:token" element={<InviteAcceptancePage />} />
      <Route path="/app/*" element={<ProtectedWorkspace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
