import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AI_CONSENT_VERSION, AI_HISTORY_CONSENT_VERSION, AI_TOPICS, isAiTopic, localAiExplanation, type AiExplanation, type AiTopic } from '../../../supabase/functions/_shared/ai-contract'
import { useAuth } from '../auth/auth-context'
import { supabase } from '../../lib/supabase'

type AiConfiguration = {
  enabled: boolean
  provider: 'gemini'
  consentVersion: string
  hasPersonalKey: boolean
}

type AiResponse = {
  answer: string
  provider: 'gemini'
  historySaved: boolean
}

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
}

type SpeechResultLike = ArrayLike<{ transcript: string }> & { isFinal: boolean }
type SpeechRecognitionEventLike = Event & {
  resultIndex: number
  results: ArrayLike<SpeechResultLike>
}
type SpeechRecognitionErrorLike = Event & { error: string }
type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike
  webkitSpeechRecognition?: new () => SpeechRecognitionLike
}

const VOICE_INPUT_MAX_DURATION_MS = 120_000
const VOICE_RESTART_DELAY_MS = 250

function errorText(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
      ? error.message
      : ''
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : ''
  if (
    message.includes('ai_chat_messages') &&
    (code === 'PGRST205' || code === '42P01' || message.includes('schema cache'))
  ) {
    return 'Supabase aún no tiene la tabla del historial. Aplica 202612300006_ai_chat_history.sql desde la raíz del proyecto con `npx supabase db push` y vuelve a intentar.'
  }
  if (message) return message
  return 'No se pudo completar la solicitud.'
}

async function assistantErrorText(error: unknown) {
  if (typeof error === 'object' && error !== null && 'context' in error && error.context instanceof Response) {
    try {
      const body: unknown = await error.context.clone().json()
      if (typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string') {
        const messages: Record<string, string> = {
          schema_not_ready: 'Falta aplicar la migración personal de IA 202612300005_personal_ai_keys.sql en Supabase.',
          service_unavailable: 'La función falló en el servidor. Revisa los secretos de Edge Functions y los logs de ai-consult en Supabase.',
          provider_disabled: 'Faltan GEMINI_MODEL o AI_CREDENTIALS_ENCRYPTION_KEY en los secretos de la Edge Function.',
          personal_key_required: 'Agrega tu clave personal de Gemini para continuar.',
          unauthorized: 'La sesión ya no es válida. Cierra sesión e inicia de nuevo.',
          invalid_api_key: 'La clave de Gemini no tiene un formato válido.',
          credential_decryption_failed: 'No se pudo descifrar tu clave guardada. Si se cambió AI_CREDENTIALS_ENCRYPTION_KEY en Supabase, vuelve a guardar tu clave desde “Administrar clave”.',
          usage_tracking_failed: 'Gemini respondió, pero no se pudo registrar el uso. El administrador debe revisar la tabla ai_usage y los logs de ai-consult en Supabase.',
          unavailable: 'Gemini rechazó la consulta o no está disponible. Verifica que tu clave personal siga activa y que el modelo GEMINI_MODEL esté habilitado en Supabase.',
          timeout: 'Gemini tardó demasiado en responder. Intenta de nuevo en unos momentos.',
          invalid_response: 'Gemini devolvió una respuesta vacía o inválida. El administrador debe revisar el modelo GEMINI_MODEL configurado.',
          provider_unavailable: 'El servidor no pudo completar la consulta. Revisa los logs de ai-consult en Supabase; no compartas claves ni secretos.',
        }
        if (messages[body.code]) return messages[body.code]
        return `La función de IA respondió con el código ${body.code}.`
      }
    } catch {
      return errorText(error)
    }
  }
  return errorText(error)
}

type AuthUser = ReturnType<typeof useAuth>['user']

export function AssistantPage() {
  const { user } = useAuth()
  return <AssistantPageContent key={user?.id ?? 'anonymous'} user={user} />
}

function AssistantPageContent({ user }: { user: AuthUser }) {
  const [configuration, setConfiguration] = useState<AiConfiguration | null>(null)
  const [topic, setTopic] = useState<AiTopic>('budget_basics')
  const [personalApiKey, setPersonalApiKey] = useState('')
  const [consent, setConsent] = useState(false)
  const [historyConsent, setHistoryConsent] = useState(false)
  const [consentBusy, setConsentBusy] = useState(false)
  const [historyBusy, setHistoryBusy] = useState(false)
  const [keyBusy, setKeyBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [localExplanation, setLocalExplanation] = useState<AiExplanation | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const voiceSessionActiveRef = useRef(false)
  const voiceDeadlineRef = useRef(0)
  const voiceStopTimerRef = useRef<number | null>(null)
  const voiceRestartTimerRef = useRef<number | null>(null)
  const speechRecognitionConstructorRef = useRef<SpeechWindow['SpeechRecognition'] | null>(null)
  const chatEndRef = useRef<HTMLDivElement | null>(null)

  function clearVoiceTimers() {
    if (voiceStopTimerRef.current !== null) window.clearTimeout(voiceStopTimerRef.current)
    if (voiceRestartTimerRef.current !== null) window.clearTimeout(voiceRestartTimerRef.current)
    voiceStopTimerRef.current = null
    voiceRestartTimerRef.current = null
  }

  function stopVoiceInput() {
    voiceSessionActiveRef.current = false
    clearVoiceTimers()
    const recognition = recognitionRef.current
    recognitionRef.current = null
    recognition?.stop()
    setListening(false)
  }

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

        const { data: savedHistoryConsent, error: historyConsentError } = await supabase.from('ai_consents')
          .select('granted_at, revoked_at')
          .eq('user_id', user.id)
          .eq('provider', data.provider)
          .eq('consent_version', AI_HISTORY_CONSENT_VERSION)
          .not('granted_at', 'is', null)
          .is('revoked_at', null)
          .maybeSingle()
        if (historyConsentError) throw historyConsentError
        if (active) setHistoryConsent(Boolean(savedHistoryConsent))
        if (active && savedHistoryConsent) {
          try {
            const { data: history, error: historyError } = await supabase.from('ai_chat_messages')
              .select('id, role, content')
              .eq('user_id', user.id)
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
            if (historyError) throw historyError
            if (active) setMessages((history ?? []).map((item) => ({
              id: item.id,
              role: item.role as ChatMessage['role'],
              text: item.content,
            })))
          } catch (historyError) {
            if (active) setError(`No se pudo cargar el historial guardado: ${errorText(historyError)}`)
          }
        }
      } catch (configError) {
        if (active) setMessage(`No se pudo consultar la configuración de IA: ${await assistantErrorText(configError)}`)
      }
    }
    void loadConfiguration()
    return () => {
      active = false
      voiceSessionActiveRef.current = false
      clearVoiceTimers()
      recognitionRef.current?.stop()
      recognitionRef.current = null
      window.speechSynthesis?.cancel()
    }
  }, [user])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }, [messages])

  async function updateConsent(nextConsent: boolean) {
    if (!supabase || !user || !configuration) return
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
      if (!nextConsent) stopVoiceInput()
      setConsent(nextConsent)
    } catch (consentError) {
      setError(errorText(consentError))
    } finally {
      setConsentBusy(false)
    }
  }

  async function updateHistoryConsent(nextConsent: boolean) {
    if (!supabase || !user) return
    setHistoryBusy(true)
    setError('')
    try {
      const consentRecord = {
        user_id: user.id,
        provider: 'gemini',
        consent_version: AI_HISTORY_CONSENT_VERSION,
      }
      const result = nextConsent
        ? await supabase.from('ai_consents').upsert({
            ...consentRecord,
            granted_at: new Date().toISOString(),
            revoked_at: null,
          }, { onConflict: 'user_id,provider,consent_version' })
        : await supabase.from('ai_consents').update({ revoked_at: new Date().toISOString() })
            .eq('user_id', user.id)
            .eq('provider', 'gemini')
            .eq('consent_version', AI_HISTORY_CONSENT_VERSION)
      if (result.error) throw result.error
      setHistoryConsent(nextConsent)
      if (nextConsent) {
        const { data: history, error: historyError } = await supabase.from('ai_chat_messages')
          .select('id, role, content')
          .eq('user_id', user.id)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
        if (historyError) throw historyError
        const savedMessages = (history ?? []).map((item) => ({
          id: item.id,
          role: item.role as ChatMessage['role'],
          text: item.content,
        }))
        setMessages((current) => {
          const savedIds = new Set(savedMessages.map((item) => item.id))
          return [...savedMessages, ...current.filter((item) => !savedIds.has(item.id))]
        })
        setMessage('El historial está activado. Las conversaciones nuevas se guardarán en Supabase; los mensajes anteriores de esta sesión no se incluyen.')
      } else {
        setMessage('El historial se desactivó. Lo ya guardado se conserva hasta que elijas borrarlo.')
      }
    } catch (historyConsentError) {
      setError(errorText(historyConsentError))
    } finally {
      setHistoryBusy(false)
    }
  }

  async function clearChatHistory() {
    if (!supabase || !user) return
    setHistoryBusy(true)
    setError('')
    try {
      const { error: deleteError } = await supabase.from('ai_chat_messages')
        .delete()
        .eq('user_id', user.id)
      if (deleteError) throw deleteError
      setMessages([])
      setMessage('Se borró tu historial guardado de Supabase.')
    } catch (historyError) {
      setError(errorText(historyError))
    } finally {
      setHistoryBusy(false)
    }
  }

  async function savePersonalApiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !personalApiKey.trim()) return
    setKeyBusy(true)
    setError('')
    try {
      const { error: saveError } = await supabase.functions.invoke('ai-consult', {
        method: 'PUT',
        body: { apiKey: personalApiKey.trim() },
      })
      if (saveError) throw saveError
      setPersonalApiKey('')
      setConfiguration((current) => current ? { ...current, hasPersonalKey: true } : current)
      setMessage('Tu clave personal de Gemini quedó guardada cifrada en Supabase; no se devolverá a este navegador.')
    } catch (saveError) {
      setError(`No se pudo guardar la clave: ${await assistantErrorText(saveError)}`)
    } finally {
      setKeyBusy(false)
    }
  }

  async function removePersonalApiKey() {
    if (!supabase) return
    setKeyBusy(true)
    setError('')
    try {
      const { error: removeError } = await supabase.functions.invoke('ai-consult', { method: 'DELETE' })
      if (removeError) throw removeError
      setConfiguration((current) => current ? { ...current, hasPersonalKey: false } : current)
      setConsent(false)
      setMessage('Se eliminó tu clave personal y se revocó el consentimiento de IA.')
    } catch (removeError) {
      setError(`No se pudo eliminar la clave: ${await assistantErrorText(removeError)}`)
    } finally {
      setKeyBusy(false)
    }
  }

  function toggleVoiceInput() {
    setError('')
    if (listening) {
      stopVoiceInput()
      return
    }
    const speechWindow = window as SpeechWindow
    const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setError('El dictado por voz no está disponible en este navegador. Puedes escribir tu pregunta.')
      return
    }

    speechRecognitionConstructorRef.current = SpeechRecognition
    voiceSessionActiveRef.current = true
    voiceDeadlineRef.current = Date.now() + VOICE_INPUT_MAX_DURATION_MS
    setListening(true)

    const startRecognition = () => {
      if (!voiceSessionActiveRef.current || Date.now() >= voiceDeadlineRef.current) {
        stopVoiceInput()
        return
      }

      try {
        const Recognition = speechRecognitionConstructorRef.current
        if (!Recognition) {
          stopVoiceInput()
          return
        }
        const recognition = new Recognition()
        recognition.lang = 'es-MX'
        recognition.continuous = true
        recognition.interimResults = false
        recognition.onresult = (event) => {
          const transcript = Array.from({ length: event.results.length - event.resultIndex }, (_, offset) => {
            const result = event.results[event.resultIndex + offset]
            return result?.isFinal ? result[0]?.transcript ?? '' : ''
          }).filter(Boolean).join(' ').trim()
          if (transcript) {
            setQuestion((current) => `${current.trim()}${current.trim() ? ' ' : ''}${transcript}`)
          }
        }
        recognition.onerror = (event) => {
          const voiceErrors: Record<string, string> = {
            network: 'El servicio de voz del navegador no pudo conectarse. Prueba Chrome o Edge, revisa tu conexión y los permisos del micrófono, o escribe tu pregunta.',
            'not-allowed': 'Permite el acceso al micrófono para este sitio en la configuración del navegador.',
            'service-not-allowed': 'El navegador bloqueó su servicio de reconocimiento de voz. Prueba Chrome o Edge, o escribe tu pregunta.',
            'audio-capture': 'No se encontró un micrófono disponible. Conecta uno o escribe tu pregunta.',
            'no-speech': 'No se detectó voz. Intenta hablar de nuevo o escribe tu pregunta.',
          }
          setError(voiceErrors[event.error] ?? `No se pudo reconocer la voz (${event.error}). Puedes intentar de nuevo o escribir tu pregunta.`)
          if (event.error !== 'no-speech') {
            stopVoiceInput()
          }
        }
        recognition.onend = () => {
          if (recognitionRef.current !== recognition) return
          recognitionRef.current = null
          if (voiceSessionActiveRef.current && Date.now() < voiceDeadlineRef.current) {
            voiceRestartTimerRef.current = window.setTimeout(startRecognition, VOICE_RESTART_DELAY_MS)
          } else {
            stopVoiceInput()
          }
        }
        recognitionRef.current = recognition
        recognition.start()
      } catch (voiceError) {
        stopVoiceInput()
        setError(errorText(voiceError))
      }
    }

    voiceStopTimerRef.current = window.setTimeout(stopVoiceInput, VOICE_INPUT_MAX_DURATION_MS)
    startRecognition()
  }

  function speakAnswer(text: string) {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      setError('La respuesta está en el chat. La lectura en voz alta no está disponible en este dispositivo.')
      return false
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'es-MX'
    window.speechSynthesis.speak(utterance)
    return true
  }

  async function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = question.trim()
    if (!text || busy) return
    if (!configuration?.enabled || !configuration.hasPersonalKey || !consent || !supabase) {
      setError('Configura tu clave personal de Gemini y acepta el consentimiento antes de enviar preguntas.')
      return
    }
    if (text.length > 1200) {
      setError('La pregunta debe tener 1,200 caracteres o menos.')
      return
    }

    setBusy(true)
    setError('')
    setMessage('')
    setLocalExplanation(null)
    setQuestion('')
    setMessages((current) => [...current, {
      id: crypto.randomUUID(),
      role: 'user',
      text,
    }])
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<AiResponse>('ai-consult', {
        body: { question: text },
      })
      if (invokeError) throw invokeError
      if (!data?.answer) throw new Error('La respuesta de IA no está disponible.')
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: data.answer,
      }])
      const voiceStarted = speakAnswer(data.answer)
      const responseNotice = data.historySaved
        ? 'Respuesta de Gemini. La conversación quedó guardada en Supabase.'
        : historyConsent
          ? 'Respuesta de Gemini, pero no se pudo guardar el historial.'
          : 'Respuesta de Gemini. El historial no se guardó.'
      setMessage(voiceStarted ? `${responseNotice} Se leyó en voz alta.` : responseNotice)
    } catch (requestError) {
      setError(`No se pudo obtener respuesta: ${await assistantErrorText(requestError)}`)
    } finally {
      setBusy(false)
    }
  }

  function showLocalGuide() {
    setLocalExplanation(localAiExplanation(topic))
    setError('')
    setMessage('Guía local: no se envió ninguna pregunta a un proveedor externo.')
  }

  const canChat = Boolean(configuration?.enabled && configuration.hasPersonalKey && consent && supabase && !historyBusy)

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
          Pregunta escribiendo o dictando. La respuesta aparecerá aquí y se leerá en voz alta. El asistente no recibe los registros de PlanDuo.
        </p>

        {configuration && (
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input
              className="mt-1"
              type="checkbox"
              checked={consent}
              disabled={!configuration.enabled || !configuration.hasPersonalKey || consentBusy || keyBusy}
              onChange={(event) => void updateConsent(event.currentTarget.checked)}
            />
            <span>
              Acepto que la transcripción o el texto de mis preguntas se envíe a Google Gemini para generar respuestas.
              No se adjuntan movimientos, saldos ni otros datos de mi hogar. Evitaré decir contraseñas, números de cuenta,
              tarjetas o datos personales. El servicio de voz del navegador/dispositivo puede procesar el audio.
            </span>
          </label>
        )}

        {!configuration && !message && (
          <p className="mt-4 rounded-xl bg-sand-50 p-3 text-sm text-slate-700" role="status">
            Comprobando la configuración del asistente…
          </p>
        )}
        {configuration && !configuration.enabled && (
          <p className="mt-4 rounded-xl bg-sand-50 p-3 text-sm text-slate-700">
            El servicio aún no está listo. El administrador debe configurar <code>GEMINI_MODEL</code> y
            <code> AI_CREDENTIALS_ENCRYPTION_KEY</code> como secretos de la Edge Function y desplegar <code>ai-consult</code>.
          </p>
        )}

        {configuration?.enabled && (
          <div className="mt-4 rounded-xl bg-sand-50 p-4">
            <h2 className="font-semibold">Tu clave personal de Gemini</h2>
            <p className="mt-1 text-sm text-slate-700">
              {configuration.hasPersonalKey
                ? 'Tu clave está guardada de forma cifrada en el servidor y no vuelve a mostrarse. PlanDuo nunca usa la clave de otra persona.'
                : 'El inicio de sesión con Google no crea una clave de Gemini. Crea una en Google AI Studio y guárdala aquí.'}
            </p>
            {configuration.hasPersonalKey ? (
              <>
                <p className="mt-3 text-sm font-semibold text-petrol-800" role="status">
                  Clave personal de Gemini activada para esta cuenta.
                </p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold">Administrar clave</summary>
                  <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => void savePersonalApiKey(event)}>
                    <label className="field min-w-64 flex-1">
                      Nueva clave personal (opcional)
                      <input
                        type="password"
                        autoComplete="new-password"
                        value={personalApiKey}
                        onChange={(event) => setPersonalApiKey(event.currentTarget.value)}
                        maxLength={512}
                        placeholder="Clave de Google AI Studio"
                        disabled={keyBusy}
                      />
                    </label>
                    <button className="button-secondary" type="submit" disabled={keyBusy || !personalApiKey.trim()}>
                      {keyBusy ? 'Guardando…' : 'Reemplazar clave'}
                    </button>
                    <button className="button-secondary" type="button" disabled={keyBusy} onClick={() => void removePersonalApiKey()}>
                      Eliminar mi clave
                    </button>
                  </form>
                </details>
              </>
            ) : (
              <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => void savePersonalApiKey(event)}>
                <label className="field min-w-64 flex-1">
                  Pega tu clave personal
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={personalApiKey}
                    onChange={(event) => setPersonalApiKey(event.currentTarget.value)}
                    maxLength={512}
                    placeholder="Clave de Google AI Studio"
                    disabled={keyBusy}
                    required
                  />
                </label>
                <button className="button-secondary" type="submit" disabled={keyBusy || !personalApiKey.trim()}>
                  {keyBusy ? 'Guardando…' : 'Guardar mi clave'}
                </button>
              </form>
            )}
            <p className="mt-2 text-xs text-slate-600">
              Cada cuenta usa su propia clave de Google. Las cuotas y límites del proveedor siguen aplicando. No compartas la clave con nadie ni la pongas en el chat.
            </p>
          </div>
        )}

        {configuration && (
          <div className="mt-4 rounded-xl bg-sand-50 p-4">
            <label className="flex items-start gap-3 text-sm">
              <input
                className="mt-1"
                type="checkbox"
                checked={historyConsent}
                disabled={historyBusy || busy}
                onChange={(event) => void updateHistoryConsent(event.currentTarget.checked)}
              />
              <span>
                Guardar mis nuevas preguntas y respuestas en Supabase para verlas cuando vuelva. Desde PlanDuo, cada cuenta solo puede consultar su propio historial.
                Puedo desactivar el guardado o borrar todo el historial cuando quiera.
              </span>
            </label>
            {historyConsent && messages.length > 0 && (
              <button
                className="button-secondary mt-3"
                type="button"
                disabled={historyBusy || busy}
                onClick={() => void clearChatHistory()}
              >
                {historyBusy ? 'Procesando…' : 'Borrar historial guardado'}
              </button>
            )}
          </div>
        )}

        <form className="mt-5 space-y-3" onSubmit={(event) => void submitQuestion(event)}>
          <label className="field">
            Tu pregunta
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.currentTarget.value)}
              maxLength={1200}
              rows={3}
              placeholder="Ej. ¿Cómo puedo empezar a organizar un presupuesto?"
              disabled={!canChat || busy}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className="button-secondary"
              type="button"
              disabled={!canChat || busy}
              onClick={toggleVoiceInput}
            >
              {listening ? 'Detener dictado' : 'Preguntar con voz'}
            </button>
            <button className="button-primary" type="submit" disabled={!canChat || busy || !question.trim()}>
              {busy ? 'Preparando respuesta…' : 'Enviar pregunta'}
            </button>
          </div>
          {listening && (
            <p className="text-xs text-slate-600">
              El dictado puede seguir activo hasta 2 minutos; puedes detenerlo antes.
            </p>
          )}
          <p className="text-xs text-slate-600">
            {historyConsent
              ? 'El historial se guarda en Supabase solo porque activaste el consentimiento.'
              : 'El historial permanece solo en memoria y se pierde al salir; no se guarda en el navegador ni en Supabase.'}
          </p>
        </form>

        <details className="mt-5">
          <summary className="cursor-pointer font-semibold">Consultar una guía local sin enviar preguntas</summary>
          <label className="field mt-3">Tema
            <select value={topic} onChange={(event) => {
              if (isAiTopic(event.currentTarget.value)) setTopic(event.currentTarget.value)
            }}>
              {Object.entries(AI_TOPICS).map(([key, item]) => (
                <option key={key} value={key}>{item.label}</option>
              ))}
            </select>
          </label>
          <button className="button-secondary mt-3" type="button" onClick={showLocalGuide}>Ver guía local</button>
        </details>
      </section>

      {error && <p className="error-message mt-4" role="alert">{error}</p>}
      {message && <p className="mt-4 rounded-xl bg-mint-100 p-3 text-sm text-petrol-950" role="status">{message}</p>}

      {messages.length > 0 && (
        <section className="panel mt-4" aria-label="Conversación" aria-live="polite">
          <h2 className="text-lg font-semibold">Chat</h2>
          <ol className="mt-4 space-y-4">
            {messages.map((chatMessage) => (
              <li
                className={`max-w-[90%] whitespace-pre-wrap rounded-2xl p-4 text-sm ${
                  chatMessage.role === 'user' ? 'ml-auto bg-petrol-800 text-white' : 'bg-sand-50 text-petrol-950'
                }`}
                key={chatMessage.id}
              >
                <p className="mb-1 text-xs font-semibold">{chatMessage.role === 'user' ? 'Tú' : 'Asistente'}</p>
                <p>{chatMessage.text}</p>
                {chatMessage.role === 'assistant' && (
                  <button
                    className="mt-2 text-xs font-semibold underline"
                    type="button"
                    onClick={() => speakAnswer(chatMessage.text)}
                  >
                    Escuchar respuesta
                  </button>
                )}
              </li>
            ))}
          </ol>
          <div ref={chatEndRef} />
          <p className="mt-4 text-xs text-slate-500">La respuesta es educativa y no sustituye asesoría financiera profesional.</p>
        </section>
      )}

      {localExplanation && (
        <section className="panel mt-4" aria-live="polite">
          <p className="eyebrow">Guía educativa local</p>
          <h2>{localExplanation.summary}</h2>
          {([
            ['Puntos clave', localExplanation.reasons],
            ['Opciones generales', localExplanation.alternatives],
            ['Supuestos', localExplanation.assumptions],
            ['Avisos', localExplanation.warnings],
          ] as const).filter(([, items]) => items.length > 0).map(([heading, items]) => (
            <div className="mt-4" key={heading}>
              <h3 className="font-semibold">{heading}</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
