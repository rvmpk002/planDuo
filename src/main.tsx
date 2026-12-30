import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './features/auth/AuthProvider'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
})

localStorage.removeItem('planduo.demo.transactions.v1')
sessionStorage.removeItem('planduo.demo.enabled')
const supabaseProjectRef = import.meta.env.VITE_SUPABASE_URL?.match(
  /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/i,
)?.[1]
if (supabaseProjectRef) localStorage.removeItem(`sb-${supabaseProjectRef}-auth-token`)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error: unknown) => {
    console.error('No se pudo registrar el modo instalable de PlanDuo.', error)
  })
}
