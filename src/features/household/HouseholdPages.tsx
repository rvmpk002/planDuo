import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Copy, Link2, UsersRound } from 'lucide-react'
import { useAuth } from '../auth/auth-context'
import { supabase } from '../../lib/supabase'

type HouseholdInvitation = {
  id: string
  expires_at: string
  accepted_at: string | null
  revoked_at: string | null
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function InviteAcceptancePage() {
  const { token } = useParams()
  const { user, configured } = useAuth()
  const navigate = useNavigate()
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!configured) {
    return <main className="mx-auto max-w-xl p-6"><h1>Invitación no disponible</h1><p className="mt-3">Configura Supabase para aceptar enlaces de invitación reales.</p></main>
  }
  if (!user && token) {
    return <Navigate to={`/auth?next=${encodeURIComponent(`/invite/${token}`)}`} replace />
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      setError('El enlace de invitación no tiene un formato válido.')
      return
    }
    if (!consent) {
      setError('Necesitas aceptar explícitamente compartir los movimientos marcados como compartidos.')
      return
    }
    if (!supabase || !user) {
      setError('Inicia sesión antes de aceptar la invitación.')
      return
    }
    setBusy(true)
    try {
      const tokenHash = await hashToken(token)
      const { error: acceptError } = await supabase.rpc('accept_invitation', {
        p_token_hash: tokenHash,
        p_share_consent: true,
      })
      if (acceptError) throw acceptError
      navigate('/onboarding', { replace: true })
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : 'No se pudo aceptar la invitación.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-sand-50 px-5 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6">
        <Link className="text-sm font-bold text-petrol-800" to="/">PlanDuo</Link>
        <UsersRound className="mt-7 text-petrol-800" size={30} aria-hidden="true" />
        <h1 className="mt-3">Te invitaron a un hogar compartido</h1>
        <p className="mt-3 text-slate-600">Solo se mostrarán los movimientos que sus integrantes marquen como compartidos. Los registros privados seguirán siendo privados.</p>
        {user
          ? <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
            <label className="flex items-start gap-3 text-sm">
              <input className="mt-1" type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              <span>Acepto unirme y compartir los movimientos que marque como compartidos. Entiendo que mi información privada no se comparte automáticamente.</span>
            </label>
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="button-primary w-full" disabled={busy || !consent}>{busy ? 'Aceptando…' : 'Aceptar invitación'}</button>
          </form>
          : <p className="mt-5 text-sm text-slate-600">Inicia sesión para continuar; el token del enlace se conserva durante el acceso.</p>}
      </section>
    </main>
  )
}

export function PartnerPage({ demoMode }: { demoMode: boolean }) {
  const { user, configured } = useAuth()
  const [householdId, setHouseholdId] = useState<string | null>(null)
  const [role, setRole] = useState<string | null>(null)
  const [invitation, setInvitation] = useState<HouseholdInvitation | null>(null)
  const [activeInvitation, setActiveInvitation] = useState(false)
  const [consent, setConsent] = useState(false)
  const [inviteLink, setInviteLink] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [remoteLoading, setRemoteLoading] = useState(true)
  const shouldLoadRemote = !demoMode && configured && Boolean(user && supabase)

  useEffect(() => {
    if (!shouldLoadRemote || !user || !supabase) return
    async function load() {
      try {
        const { data: profile, error: profileError } = await supabase!
          .from('profiles')
          .select('current_household_id')
          .eq('id', user!.id)
          .single()
        if (profileError) throw profileError
        if (!profile.current_household_id) throw new Error('Configura primero tu hogar.')
        const { data: membership, error: membershipError } = await supabase!
          .from('household_members')
          .select('role')
          .eq('household_id', profile.current_household_id)
          .eq('user_id', user!.id)
          .eq('status', 'active')
          .maybeSingle()
        if (membershipError) throw membershipError
        if (!membership) throw new Error('No encontramos una membresía activa para este hogar.')
        setHouseholdId(profile.current_household_id)
        setRole(membership.role)
        const { data, error: invitationError } = await supabase!
          .from('invitations')
          .select('id, expires_at, accepted_at, revoked_at')
          .eq('household_id', profile.current_household_id)
          .eq('created_by', user!.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (invitationError) throw invitationError
        setInvitation(data as HouseholdInvitation | null)
        setActiveInvitation(Boolean(
          data &&
          !data.accepted_at &&
          !data.revoked_at &&
          Date.parse(data.expires_at) > Date.now(),
        ))
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'No se pudo cargar el hogar.')
      } finally {
        setRemoteLoading(false)
      }
    }
    void Promise.resolve().then(load)
  }, [shouldLoadRemote, user])

  async function createInvitation() {
    setError('')
    setMessage('')
    if (!consent) {
      setError('Confirma que aceptas compartir solo los movimientos que marques como compartidos.')
      return
    }
    if (!supabase || !householdId) {
      setError('No hay un hogar remoto listo para crear invitaciones.')
      return
    }
    try {
      const randomBytes = crypto.getRandomValues(new Uint8Array(32))
      const token = [...randomBytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
      const tokenHash = await hashToken(token)
      const { error: createError } = await supabase.rpc('create_invitation', {
        p_household_id: householdId,
        p_token_hash: tokenHash,
        p_expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        p_share_consent: true,
      })
      if (createError) throw createError
      setInvitation({
        id: 'current-session-only',
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        accepted_at: null,
        revoked_at: null,
      })
      setActiveInvitation(true)
      setInviteLink(`${window.location.origin}/invite/${token}`)
      setMessage('Enlace creado. Se muestra una sola vez; la base de datos solo conserva el hash.')
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'No se pudo crear la invitación.')
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      setMessage('Enlace copiado. Compártelo solo con la persona invitada.')
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : 'No se pudo copiar. Selecciona y copia el enlace manualmente.')
    }
  }

  async function revokeInvitation() {
    if (!invitation || !supabase || !window.confirm('¿Revocar este enlace de invitación?')) return
    setError('')
    try {
      const { error: revokeError } = await supabase.rpc('revoke_invitation', { p_invitation_id: invitation.id })
      if (revokeError) throw revokeError
      setInvitation({ ...invitation, revoked_at: new Date().toISOString() })
      setActiveInvitation(false)
      setInviteLink('')
      setMessage('Invitación revocada.')
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : 'No se pudo revocar la invitación.')
    }
  }

  if (shouldLoadRemote && remoteLoading) return <p aria-busy="true">Cargando hogar…</p>

  return <section className="panel">
    <p className="eyebrow">Tu hogar</p>
    <h1>Finanzas en pareja</h1>
    {demoMode || !configured
      ? <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Las invitaciones reales requieren iniciar sesión y configurar Supabase. Esta demo no envía invitaciones.</p>
      : <>
        <p className="mt-3 text-slate-600">Comparte solo los registros que marques como compartidos; las cuentas privadas no se muestran a tu pareja.</p>
        {role === 'owner' && householdId && !activeInvitation && (
          <div className="mt-5 space-y-4">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
              <span>Confirmo que entiendo el alcance del vínculo y autorizo crear un enlace de un solo uso, válido por siete días.</span>
            </label>
            <button className="button-primary" onClick={() => void createInvitation()}><Link2 size={18} /> Crear invitación</button>
          </div>
        )}
        {role !== 'owner' && <p className="mt-4 text-sm text-slate-600">Solo la persona propietaria del hogar puede crear invitaciones.</p>}
        {activeInvitation && invitation && <div className="mt-5 rounded-xl bg-sand-50 p-4">
          <p className="font-semibold">Invitación pendiente</p>
          <p className="mt-1 text-sm text-slate-600">Expira el {new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' }).format(new Date(invitation.expires_at))}.</p>
          {inviteLink && <div className="mt-3 flex flex-wrap gap-2"><input className="min-w-0 flex-1 rounded-lg border px-3 py-2" aria-label="Enlace de invitación" readOnly value={inviteLink} /><button className="button-secondary" onClick={() => void copyInvite()}><Copy size={16} /> Copiar</button></div>}
          <button className="mt-3 text-sm font-semibold text-red-800 underline" onClick={() => void revokeInvitation()}>Revocar enlace</button>
        </div>}
      </>}
    {error && <p className="error-message mt-4" role="alert">{error}</p>}
    {message && <p className="mt-4 rounded-xl bg-mint-100 p-3 text-sm text-petrol-950" role="status">{message}</p>}
  </section>
}
