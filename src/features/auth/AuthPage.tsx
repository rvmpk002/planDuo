import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from './auth-context'

export function AuthPage() {
  const { signIn, signInWithGoogle, signUp, resetPassword, configured } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const nextPath = searchParams.get('next')
  const safeNextPath = nextPath && /^\/invite\/[a-f0-9]{64}$/.test(nextPath) ? nextPath : '/onboarding'
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [googleBusy, setGoogleBusy] = useState(false)
  const [message, setMessage] = useState('')
  const schema = z.object({
    email: z.email('Ingresa un correo válido'),
    password: z.string().optional(),
  }).superRefine((values, context) => {
    if (mode !== 'reset' && (!values.password || values.password.length < 8)) {
      context.addIssue({ code: 'custom', path: ['password'], message: 'Mínimo 8 caracteres' })
    }
  })
  type FormValues = z.infer<typeof schema>
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  })

  async function submit(values: FormValues) {
    setMessage('')
    const result = mode === 'reset'
      ? await resetPassword(values.email)
      : mode === 'signup'
        ? await signUp(values.email, values.password ?? '', `${window.location.origin}${safeNextPath}`)
        : await signIn(values.email, values.password ?? '')
    if (!result.error && mode === 'signin' && safeNextPath !== '/onboarding') navigate(safeNextPath)
    setMessage(result.error
      ? result.error.message
      : mode === 'reset'
        ? 'Revisa tu correo para restablecer la contraseña.'
        : mode === 'signup'
          ? 'Cuenta creada. Revisa tu correo si la confirmación está habilitada.'
          : 'Sesión iniciada.')
  }

  async function continueWithGoogle() {
    setMessage('')
    setGoogleBusy(true)
    try {
      const result = await signInWithGoogle(`${window.location.origin}${safeNextPath}`)
      if (result.error) setMessage(result.error.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo iniciar sesión con Google.')
    } finally {
      setGoogleBusy(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-sand-50 px-5 py-10">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <Link className="text-sm font-bold text-petrol-800" to="/">← PlanDuo</Link>
        <h1 className="mt-6 text-3xl font-bold text-petrol-950">
          {mode === 'reset' ? 'Recuperar contraseña' : mode === 'signup' ? 'Crear cuenta' : 'Iniciar sesión'}
        </h1>
        {!configured && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900" role="status">
            Supabase no está configurado. El acceso y los datos remotos no están disponibles; no se usarán datos locales.
          </p>
        )}
        <form className="mt-6 space-y-4" onSubmit={handleSubmit(submit)} noValidate>
          <label className="block text-sm font-semibold">Correo
            <input className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" type="email" autoComplete="email" {...register('email')} />
            {errors.email && <span className="mt-1 block text-sm text-red-700">{errors.email.message}</span>}
          </label>
          {mode !== 'reset' && (
            <label className="block text-sm font-semibold">Contraseña
              <input className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} {...register('password')} />
              {errors.password && <span className="mt-1 block text-sm text-red-700">{errors.password.message}</span>}
            </label>
          )}
          <button className="w-full rounded-xl bg-petrol-800 px-4 py-3 font-bold text-white disabled:opacity-60" disabled={isSubmitting || googleBusy || !configured}>
            {mode === 'reset' ? 'Enviar enlace' : mode === 'signup' ? 'Crear cuenta' : 'Entrar'}
          </button>
        </form>
        {mode !== 'reset' && (
          <>
            <div className="my-5 flex items-center gap-3 text-sm text-slate-500">
              <span className="h-px flex-1 bg-slate-200" />
              <span>o continúa con</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <button
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              type="button"
              disabled={!configured || isSubmitting || googleBusy}
              onClick={() => void continueWithGoogle()}
            >
              {googleBusy ? 'Conectando con Google…' : 'Continuar con Google'}
            </button>
          </>
        )}
        {message && <p className="mt-4 rounded-xl bg-slate-100 p-3 text-sm" role="status">{message}</p>}
        <div className="mt-5 flex flex-wrap gap-3 text-sm font-semibold text-petrol-800">
          {mode !== 'signin' && <button type="button" onClick={() => setMode('signin')}>Iniciar sesión</button>}
          {mode !== 'signup' && <button type="button" onClick={() => setMode('signup')}>Crear cuenta</button>}
          {mode !== 'reset' && <button type="button" onClick={() => setMode('reset')}>Olvidé mi contraseña</button>}
        </div>
      </section>
    </main>
  )
}
