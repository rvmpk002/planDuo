import { useEffect, useState } from 'react'
import { AI_CONSENT_VERSION, AI_TOPICS, isAiTopic, localAiExplanation, type AiExplanation, type AiTopic } from '../../../supabase/functions/_shared/ai-contract'
import { useAuth } from '../auth/auth-context'
import { supabase } from '../../lib/supabase'

type AiConfiguration = {
  enabled: boolean
  provider: 'gemini' | 'groq' | null
  consentVersion: string
}

type AiResponse = {
  explanation: AiExplanation
  provider: 'gemini' | 'groq'
}

export function AssistantPage() {
  const { user } = useAuth()
  const [configuration, setConfiguration] = useState<AiConfiguration | null>(null)
  const [topic, setTopic] = useState<AiTopic>('budget_basics')
  const [consent, setConsent] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [explanation, setExplanation] = useState<AiExplanation | null>(null)
  const [source, setSource] = useState<'local' | 'ai'>('local')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadConfiguration() {
      if (!supabase || !user) return
      try {
        const { data, error: configError } = await supabase.functions.invoke<AiConfiguration>('ai-consult', {
          method: 'GET',
        })
        if (configError) throw configError
        if (!data) throw new Error('No recibimos la configuración de IA.')
        if (!active) return
        setConfiguration(data)
        if (!data.provider) return

        const { data: savedConsent, error: consentError } = await supabase.from('ai_consents')
          .select('granted_at, revoked_at')
          .eq('user_id', user.id)
          .eq('provider', data.provider)
          .eq('consent_version', data.consentVersion)
          .not('granted_at', 'is', null)
          .is('revoked_at', null)
          .maybeSingle()
        if (consentError) throw consentError
        if (active) setConsent(Boolean(savedConsent))
      } catch {
        if (active) setMessage('No se pudo consultar la configuración de IA. La guía local sigue disponible.')
      }
    }
    void loadConfiguration()
    return () => { active = false }
  }, [user])

  async function updateConsent(nextConsent: boolean) {
    if (!supabase || !user || !configuration?.provider) return
    setConsentBusy(true)
    setError('')
    try {
      const consentRecord = {
        user_id: user.id,
        provider: configuration.provider,
        consent_version: configuration.consentVersion || AI_CONSENT_VERSION,
      }
      const result = nextConsent
        ? await supabase.from('ai_consents').upsert({
            ...consentRecord,
            granted_at: new Date().toISOString(),
            revoked_at: null,
          }, { onConflict: 'user_id,provider,consent_version' })
        : await supabase.from('ai_consents').update({ revoked_at: new Date().toISOString() })
            .eq('user_id', user.id)
            .eq('provider', configuration.provider)
            .eq('consent_version', configuration.consentVersion || AI_CONSENT_VERSION)
      if (result.error) throw result.error
      setConsent(nextConsent)
    } catch (consentError) {
      setError(consentError instanceof Error ? consentError.message : 'No se pudo guardar el consentimiento.')
    } finally {
      setConsentBusy(false)
    }
  }

  function showLocalExplanation() {
    setExplanation(localAiExplanation(topic))
    setSource('local')
    setError('')
    setMessage('Guía educativa local. No se consultó a un proveedor externo ni se usaron tus registros.')
  }

  async function requestAiExplanation() {
    setExplanation(localAiExplanation(topic))
    setSource('local')
    setError('')
    setMessage('')
    if (!configuration?.enabled || !configuration.provider || !consent || !supabase) {
      showLocalExplanation()
      return
    }

    setBusy(true)
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<AiResponse>('ai-consult', {
        body: { topic },
      })
      if (invokeError) throw invokeError
      if (!data?.explanation) throw new Error('La respuesta de IA no está disponible.')
      setExplanation(data.explanation)
      setSource('ai')
      setMessage(`Explicación genérica de ${data.provider}. No contiene datos de tu hogar.`)
    } catch {
      setMessage('La IA no está disponible ahora. Mostramos la guía local y no se cambió ningún registro.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Ayuda educativa</p>
          <h1>Asistente</h1>
        </div>
      </div>
      <section className="panel">
        <p className="text-sm text-slate-700">
          Elige un tema general. Nunca se envían tu saldo, movimientos, deudas, metas, notas, nombres ni preguntas de texto libre.
          La IA no recibe contexto de tu hogar ni determina si puedes pagar una compra.
        </p>
        <label className="field mt-4">Tema
          <select value={topic} onChange={(event) => {
            if (isAiTopic(event.currentTarget.value)) setTopic(event.currentTarget.value)
          }}>
            {Object.entries(AI_TOPICS).map(([key, item]) => (
              <option key={key} value={key}>{item.label}</option>
            ))}
          </select>
        </label>

        {configuration?.provider && (
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input
              className="mt-1"
              type="checkbox"
              checked={consent}
              disabled={!configuration.enabled || consentBusy}
              onChange={(event) => void updateConsent(event.currentTarget.checked)}
            />
            <span>
              Acepto enviar solo el tema genérico seleccionado a {configuration.provider === 'gemini' ? 'Google Gemini' : 'Groq'}.
              No se adjuntan datos de la app. El proveedor externo procesa la consulta conforme a sus políticas.
            </span>
          </label>
        )}

        {!configuration?.enabled && (
          <p className="mt-4 rounded-xl bg-sand-50 p-3 text-sm text-slate-700">
            La IA externa no está configurada. Puedes consultar las guías locales; no se enviará ninguna solicitud.
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <button className="button-secondary" type="button" onClick={showLocalExplanation}>
            Ver guía local
          </button>
          {configuration?.enabled && (
            <button
              className="button-primary"
              type="button"
              disabled={!consent || consentBusy || busy}
              onClick={() => void requestAiExplanation()}
            >
              {busy ? 'Consultando…' : 'Consultar IA'}
            </button>
          )}
        </div>
      </section>

      {error && <p className="error-message mt-4" role="alert">{error}</p>}
      {message && <p className="mt-4 rounded-xl bg-mint-100 p-3 text-sm text-petrol-950" role="status">{message}</p>}
      {explanation && (
        <section className="panel mt-4" aria-live="polite">
          <p className="eyebrow">{source === 'ai' ? 'Respuesta educativa generada' : 'Guía educativa local'}</p>
          <h2>{explanation.summary}</h2>
          {([
            ['Puntos clave', explanation.reasons],
            ['Opciones generales', explanation.alternatives],
            ['Supuestos', explanation.assumptions],
            ['Avisos', explanation.warnings],
          ] as const).filter(([, items]) => items.length > 0).map(([heading, items]) => (
            <div className="mt-4" key={heading}>
              <h3 className="font-semibold">{heading}</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          ))}
          <p className="mt-4 text-xs text-slate-500">
            La IA no sustituye los cálculos deterministas ni asesoría financiera profesional.
          </p>
        </section>
      )}
    </div>
  )
}
