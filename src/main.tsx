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

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => Promise.all(
    registrations
      .filter((registration) => registration.scope === `${window.location.origin}/`)
      .map((registration) => registration.unregister()),
  )).catch((error: unknown) => {
    console.error('No se pudo retirar el service worker anterior de PlanDuo.', error)
  })
}

if ('caches' in window) {
  void caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith('planduo-static-')).map((key) => caches.delete(key)),
  )).catch((error: unknown) => {
    console.error('No se pudo eliminar la caché estática anterior de PlanDuo.', error)
  })
}
