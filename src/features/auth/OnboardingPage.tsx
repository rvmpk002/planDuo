import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from './auth-context'
import { mxnToCents } from '../../domain/finance/money'

const schema = z.object({
  displayName: z.string().trim().min(2, 'Escribe tu nombre'),
  householdName: z.string().trim().min(2, 'Escribe un nombre para el hogar'),
  openingBalance: z.string().regex(/^-?\d+(?:\.\d{1,2})?$/, 'Usa un importe en pesos, por ejemplo 1250.00'),
  currency: z.literal('MXN'),
  timezone: z.literal('America/Mexico_City'),
})

type FormValues = z.infer<typeof schema>

export function OnboardingPage() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [message, setMessage] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { currency: 'MXN', timezone: 'America/Mexico_City', householdName: 'Nuestro hogar', openingBalance: '0.00' },
  })

  async function submit(values: FormValues) {
    setMessage('')
    try {
      if (!supabase || !user) throw new Error('Sesión no disponible')
      const { data: profile, error: profileError } = await supabase.from('profiles').update({
        display_name: values.displayName,
        locale: 'es-MX',
        currency: values.currency,
        timezone: values.timezone,
      }).eq('id', user.id).select('current_household_id').single()
      if (profileError) throw profileError
      if (!profile.current_household_id) throw new Error('No encontramos tu hogar. Cierra sesión y vuelve a entrar.')
      const { data: membership, error: membershipError } = await supabase
        .from('household_members')
        .select('household_id, role')
        .eq('user_id', user.id)
        .eq('household_id', profile.current_household_id)
        .eq('status', 'active')
        .maybeSingle()
      if (membershipError) throw membershipError
      if (!membership) throw new Error('No encontramos tu hogar. Cierra sesión y vuelve a entrar.')
      if (membership.role === 'owner') {
        const { error: householdError } = await supabase.from('households')
          .update({ name: values.householdName })
          .eq('id', membership.household_id)
        if (householdError) throw householdError
      }

      const { data: account, error: accountLookupError } = await supabase.from('accounts')
        .select('id')
        .eq('household_id', membership.household_id)
        .eq('owner_user_id', user.id)
        .maybeSingle()
      if (accountLookupError) throw accountLookupError
      if (!account) {
        const { error: accountInsertError } = await supabase.from('accounts').insert({
          household_id: membership.household_id,
          owner_user_id: user.id,
          created_by: user.id,
          name: 'Cuenta principal',
          kind: 'cash',
          opening_balance_cents: mxnToCents(values.openingBalance),
          visibility: 'private',
        })
        if (accountInsertError) throw accountInsertError
      }
      const { error: completionError } = await supabase.from('profiles')
        .update({ onboarding_completed: true })
        .eq('id', user.id)
      if (completionError) throw completionError
      navigate('/app')
    } catch (submitError) {
      if (submitError instanceof Error) setMessage(submitError.message)
      else if (typeof submitError === 'object' && submitError !== null &&
        'message' in submitError && typeof submitError.message === 'string') setMessage(submitError.message)
      else setMessage('No se pudo guardar la configuración.')
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-xl px-5 py-10">
      <div className="flex justify-between">
        <span className="font-bold text-petrol-950">PlanDuo</span>
        <button className="text-sm underline" type="button" onClick={signOut}>Cerrar sesión</button>
      </div>
      <section className="mt-10 rounded-3xl border border-slate-200 bg-white p-6">
        <p className="text-sm font-semibold text-petrol-800">Onboarding individual</p>
        <h1 className="mt-2 text-3xl font-bold text-petrol-950">Configura tu hogar</h1>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit(submit)}>
          <label className="block text-sm font-semibold">Nombre visible
            <input className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" {...register('displayName')} />
            {errors.displayName && <span className="mt-1 block text-sm text-red-700">{errors.displayName.message}</span>}
          </label>
          <label className="block text-sm font-semibold">Nombre del hogar
            <input className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" {...register('householdName')} />
            {errors.householdName && <span className="mt-1 block text-sm text-red-700">{errors.householdName.message}</span>}
          </label>
          <label className="block text-sm font-semibold">Saldo actual en tu cuenta principal (MXN)
            <input className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" inputMode="decimal" {...register('openingBalance')} />
            {errors.openingBalance && <span className="mt-1 block text-sm text-red-700">{errors.openingBalance.message}</span>}
          </label>
          <input type="hidden" {...register('currency')} />
          <input type="hidden" {...register('timezone')} />
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl bg-sand-50 p-3"><b>Moneda</b><br />MXN</div>
            <div className="rounded-xl bg-sand-50 p-3"><b>Zona horaria</b><br />CDMX</div>
          </div>
          <button className="w-full rounded-xl bg-petrol-800 px-4 py-3 font-bold text-white" disabled={isSubmitting}>Guardar configuración</button>
          {message && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{message}</p>}
        </form>
      </section>
    </main>
  )
}
