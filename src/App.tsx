import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useSearchParams } from 'react-router-dom'
import { useAuth } from './features/auth/auth-context'
import { AuthPage } from './features/auth/AuthPage'
import { LandingPage } from './app/LandingPage'
import { OnboardingPage } from './features/auth/OnboardingPage'
import { AppWorkspace } from './features/workspace/Workspace'
import { InviteAcceptancePage } from './features/household/HouseholdPages'
import { supabase } from './lib/supabase'
import { selectTextOnFocus } from './lib/select-text-on-focus'

type AccountRouteMode = 'entry' | 'onboarding' | 'workspace'
type OnboardingStatus =
  | { userId: string; completed: boolean }
  | { userId: string; error: string }

async function getOnboardingCompleted(client: NonNullable<typeof supabase>, userId: string) {
  const { data, error } = await client.from('profiles')
    .select('onboarding_completed')
    .eq('id', userId)
    .single()
  if (error) throw error
  return Boolean(data.onboarding_completed)
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && 'message' in error &&
    typeof error.message === 'string') return error.message
  return 'Error desconocido'
}

function AccountRoute({ mode }: { mode: AccountRouteMode }) {
  const { user, configured } = useAuth()
  const userId = user?.id
  const [status, setStatus] = useState<OnboardingStatus | null>(null)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    let active = true
    const client = supabase
    const id = userId
    if (!id || !configured || !client) return () => { active = false }
    const checkedClient: NonNullable<typeof supabase> = client
    const checkedUserId: string = id
    void getOnboardingCompleted(checkedClient, checkedUserId)
      .then((completed) => {
        if (active) setStatus({ userId: checkedUserId, completed })
      })
      .catch((statusError: unknown) => {
        if (active) setStatus({ userId: checkedUserId, error: getErrorMessage(statusError) })
      })
    return () => { active = false }
  }, [configured, retryCount, userId])

  if (!user || !userId) return <Navigate to="/auth" replace />
  if (!configured || !supabase) {
    return <p className="p-6" role="alert">No se puede consultar tu configuración porque Supabase no está disponible.</p>
  }
  if (!status || status.userId !== user.id) {
    return <main className="grid min-h-screen place-items-center" aria-busy="true">Comprobando la configuración de tu cuenta…</main>
  }
  if ('error' in status) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <p className="error-message" role="alert">No pudimos comprobar si ya configuraste tu hogar: {status.error}</p>
        <button className="button-secondary mt-4" type="button" onClick={() => setRetryCount((count) => count + 1)}>
          Volver a intentar
        </button>
      </main>
    )
  }
  if (mode === 'entry') {
    return <Navigate to={status.completed ? '/app' : '/onboarding'} replace />
  }
  if (mode === 'onboarding') {
    return status.completed ? <Navigate to="/app" replace /> : <OnboardingPage />
  }
  return status.completed ? <AppWorkspace /> : <Navigate to="/onboarding" replace />
}

function AuthRoute() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const nextPath = searchParams.get('next')
  const safeNextPath = nextPath && /^\/invite\/[a-f0-9]{64}$/.test(nextPath) ? nextPath : '/onboarding'
  if (!user) return <AuthPage />
  if (safeNextPath !== '/onboarding') return <Navigate to={safeNextPath} replace />
  return <AccountRoute mode="entry" />
}

export default function App() {
  const { user, loading } = useAuth()

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-sand-50" aria-busy="true">Cargando...</main>
  }

  return (
    <div onFocusCapture={(event) => selectTextOnFocus(event.target)}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth" element={<AuthRoute />} />
        <Route path="/onboarding" element={user ? <AccountRoute mode="onboarding" /> : <Navigate to="/auth" replace />} />
        <Route path="/invite/:token" element={<InviteAcceptancePage />} />
        <Route path="/app/*" element={<AccountRoute mode="workspace" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}
