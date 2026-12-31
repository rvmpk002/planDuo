import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../src/features/auth/auth-context'
import { AssistantPage } from '../../src/features/assistant/AssistantPage'
import type { User } from '@supabase/supabase-js'
import { AI_CONSENT_VERSION, AI_HISTORY_CONSENT_VERSION } from '../../supabase/functions/_shared/ai-contract'

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  from: vi.fn(),
}))

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: mocks.invoke },
    from: mocks.from,
  },
}))

class MockUtterance {
  lang = ''

  constructor(readonly text: string) {}
}

let originalSpeechSynthesis: PropertyDescriptor | undefined
let originalSpeechRecognition: PropertyDescriptor | undefined

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  if (originalSpeechSynthesis) {
    Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis)
  } else {
    Reflect.deleteProperty(window, 'speechSynthesis')
  }
  if (originalSpeechRecognition) {
    Object.defineProperty(window, 'SpeechRecognition', originalSpeechRecognition)
  } else {
    Reflect.deleteProperty(window, 'SpeechRecognition')
  }
})

function renderAssistant() {
  const authValue: AuthContextValue = {
    user: { id: 'user-1' } as User,
    session: null,
    loading: false,
    configured: true,
    signIn: vi.fn().mockResolvedValue({ error: null }),
    signInWithGoogle: vi.fn().mockResolvedValue({ error: null }),
    signUp: vi.fn().mockResolvedValue({ error: null }),
    resetPassword: vi.fn().mockResolvedValue({ error: null }),
    signOut: vi.fn().mockResolvedValue(undefined),
  }
  render(
    <AuthContext.Provider value={authValue}>
      <AssistantPage />
    </AuthContext.Provider>,
  )
}

describe('assistant voice chat', () => {
  it('explains that the personal-key schema migration is missing when the Edge Function reports it', async () => {
    vi.clearAllMocks()
    mocks.invoke.mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(JSON.stringify({ code: 'schema_not_ready' }), { status: 503 }),
      },
    })

    renderAssistant()

    expect(await screen.findByText(/Falta aplicar la migración personal de IA 202612300005_personal_ai_keys\.sql/))
      .toBeInTheDocument()
  })

  it('explains how to diagnose failed usage tracking', async () => {
    vi.clearAllMocks()
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      not: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    }
    query.select.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    query.not.mockReturnValue(query)
    query.is.mockReturnValue(query)
    mocks.from.mockReturnValue(query)
    mocks.invoke.mockImplementation((_name: string, options?: { method?: string }) => {
      if (options?.method === 'GET') {
        return Promise.resolve({
          data: { enabled: true, provider: 'gemini', consentVersion: AI_CONSENT_VERSION, hasPersonalKey: true },
          error: null,
        })
      }
      return Promise.resolve({
        data: null,
        error: {
          message: 'Edge Function returned a non-2xx status code',
          context: new Response(JSON.stringify({ code: 'usage_tracking_failed' }), { status: 503 }),
        },
      })
    })

    renderAssistant()
    await screen.findAllByRole('checkbox')
    fireEvent.click(screen.getByLabelText(/Acepto que la transcripción/))
    await waitFor(() => expect(query.upsert).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('Tu pregunta'), { target: { value: '¿Qué hago con mi presupuesto?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pregunta' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/tabla ai_usage y los logs de ai-consult en Supabase/i)
  })

  it('saves a personal Gemini key through the Edge Function and clears the input', async () => {
    vi.clearAllMocks()
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      not: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    }
    query.select.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    query.not.mockReturnValue(query)
    query.is.mockReturnValue(query)
    mocks.from.mockReturnValue(query)
    mocks.invoke.mockImplementation((_name: string, options?: { method?: string }) => {
      if (options?.method === 'GET') {
        return Promise.resolve({
          data: { enabled: true, provider: 'gemini', consentVersion: AI_CONSENT_VERSION, hasPersonalKey: false },
          error: null,
        })
      }
      return Promise.resolve({ data: { saved: true }, error: null })
    })

    renderAssistant()
    const apiKeyInput = await screen.findByLabelText('Pega tu clave personal')
    fireEvent.change(apiKeyInput, { target: { value: 'fake-personal-key-for-test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar mi clave' }))

    await screen.findByText('Clave personal de Gemini activada para esta cuenta.')
    expect(mocks.invoke).toHaveBeenCalledWith('ai-consult', {
      method: 'PUT',
      body: { apiKey: 'fake-personal-key-for-test' },
    })
    expect(screen.getByRole('button', { name: 'Reemplazar clave' })).not.toBeVisible()
    expect(screen.getByRole('button', { name: 'Eliminar mi clave' })).not.toBeVisible()
    fireEvent.click(screen.getByText('Administrar clave'))
    expect(screen.getByLabelText('Nueva clave personal (opcional)')).toHaveValue('')
  })

  it('sends an explicitly consented question, renders the answer, and speaks it', async () => {
    vi.clearAllMocks()
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      not: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    }
    query.select.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    query.not.mockReturnValue(query)
    query.is.mockReturnValue(query)
    mocks.from.mockReturnValue(query)
    mocks.invoke.mockImplementation((_name: string, options?: { method?: string }) => {
      if (options?.method === 'GET') {
        return Promise.resolve({
          data: { enabled: true, provider: 'gemini', consentVersion: AI_CONSENT_VERSION, hasPersonalKey: true },
          error: null,
        })
      }
      return Promise.resolve({
        data: { answer: 'Empieza anotando ingresos y compromisos.', provider: 'gemini', historySaved: false },
        error: null,
      })
    })
    const synthesis = { cancel: vi.fn(), speak: vi.fn() }
    originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis')
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synthesis })
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)

    renderAssistant()
    await screen.findAllByRole('checkbox')
    fireEvent.click(screen.getByLabelText(/Acepto que la transcripción/))
    await waitFor(() => expect(query.upsert).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText('Tu pregunta'), {
      target: { value: '¿Cómo organizo mis gastos?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pregunta' }))

    expect(await screen.findByText('Empieza anotando ingresos y compromisos.')).toBeInTheDocument()
    expect(mocks.invoke).toHaveBeenCalledWith('ai-consult', {
      body: { question: '¿Cómo organizo mis gastos?' },
    })
    expect(mocks.from).not.toHaveBeenCalledWith('ai_chat_messages')
    expect(synthesis.speak).toHaveBeenCalled()

  })

  it('restarts recognition after an automatic end and stops after two minutes', async () => {
    vi.clearAllMocks()
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      not: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: { granted_at: '2026-01-01', revoked_at: null }, error: null })
        .mockResolvedValueOnce({ data: null, error: null }),
    }
    query.select.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    query.not.mockReturnValue(query)
    query.is.mockReturnValue(query)
    mocks.from.mockReturnValue(query)
    mocks.invoke.mockResolvedValue({
      data: { enabled: true, provider: 'gemini', consentVersion: AI_CONSENT_VERSION, hasPersonalKey: true },
      error: null,
    })

    const recognitions: Array<{
      continuous: boolean
      onend: (() => void) | null
      start: ReturnType<typeof vi.fn>
      stop: ReturnType<typeof vi.fn>
    }> = []
    class MockRecognition {
      continuous = false
      onend: (() => void) | null = null
      start = vi.fn()
      stop = vi.fn()

      constructor() {
        recognitions.push(this)
      }
    }
    originalSpeechRecognition = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition')
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: MockRecognition })

    renderAssistant()
    const voiceButton = await screen.findByRole('button', { name: 'Preguntar con voz' })
    await waitFor(() => expect(voiceButton).toBeEnabled())

    vi.useFakeTimers()
    fireEvent.click(voiceButton)
    expect(recognitions[0]?.continuous).toBe(true)
    expect(recognitions[0]?.start).toHaveBeenCalled()

    recognitions[0]?.onend?.()
    await act(async () => vi.advanceTimersByTimeAsync(250))
    expect(recognitions).toHaveLength(2)
    expect(recognitions[1]?.start).toHaveBeenCalled()

    await act(async () => vi.advanceTimersByTimeAsync(119_750))
    expect(recognitions[1]?.stop).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Preguntar con voz' })).toBeEnabled()
  })

  it('restores saved messages when the account history consent is active', async () => {
    vi.clearAllMocks()
    const consentQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      not: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({ data: { granted_at: '2026-01-01', revoked_at: null }, error: null }),
    }
    consentQuery.select.mockReturnValue(consentQuery)
    consentQuery.eq.mockReturnValue(consentQuery)
    consentQuery.not.mockReturnValue(consentQuery)
    consentQuery.is.mockReturnValue(consentQuery)
    const historyQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
      then: (resolve: (value: { data: { id: string; role: string; content: string }[]; error: null }) => unknown) =>
        Promise.resolve({
          data: [{ id: 'saved-message-1', role: 'assistant', content: 'Tu historial se restauró.' }],
          error: null,
        }).then(resolve),
    }
    historyQuery.select.mockReturnValue(historyQuery)
    historyQuery.eq.mockReturnValue(historyQuery)
    historyQuery.order.mockReturnValue(historyQuery)
    mocks.from.mockImplementation((table: string) => table === 'ai_chat_messages' ? historyQuery : consentQuery)
    mocks.invoke.mockResolvedValue({
      data: { enabled: true, provider: 'gemini', consentVersion: AI_CONSENT_VERSION, hasPersonalKey: true },
      error: null,
    })

    renderAssistant()

    expect(await screen.findByText('Tu historial se restauró.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Guardar mis nuevas preguntas/)).toBeChecked()
  })

  it('stores history only after separate consent and allows deleting it', async () => {
    vi.clearAllMocks()
    const consentQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      not: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    }
    consentQuery.select.mockReturnValue(consentQuery)
    consentQuery.eq.mockReturnValue(consentQuery)
    consentQuery.not.mockReturnValue(consentQuery)
    consentQuery.is.mockReturnValue(consentQuery)
    const historyQuery = {
      select: vi.fn(),
      delete: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
      then: (resolve: (value: { data: never[]; error: null }) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve),
    }
    historyQuery.select.mockReturnValue(historyQuery)
    historyQuery.delete.mockReturnValue(historyQuery)
    historyQuery.eq.mockReturnValue(historyQuery)
    historyQuery.order.mockReturnValue(historyQuery)
    mocks.from.mockImplementation((table: string) => table === 'ai_chat_messages' ? historyQuery : consentQuery)
    mocks.invoke.mockImplementation((_name: string, options?: { method?: string }) => {
      if (options?.method === 'GET') {
        return Promise.resolve({
          data: { enabled: true, provider: 'gemini', consentVersion: AI_CONSENT_VERSION, hasPersonalKey: true },
          error: null,
        })
      }
      return Promise.resolve({
        data: { answer: 'Anota tus gastos primero.', provider: 'gemini', historySaved: true },
        error: null,
      })
    })

    renderAssistant()
    await screen.findAllByRole('checkbox')
    fireEvent.click(screen.getByLabelText(/Acepto que la transcripción/))
    await waitFor(() => expect(consentQuery.upsert).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByLabelText(/Guardar mis nuevas preguntas y respuestas/))
    await waitFor(() => expect(consentQuery.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ consent_version: AI_HISTORY_CONSENT_VERSION }),
      { onConflict: 'user_id,provider,consent_version' },
    ))

    fireEvent.change(screen.getByLabelText('Tu pregunta'), { target: { value: '¿Cómo hago un presupuesto?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar pregunta' }))
    expect(await screen.findByText(/La conversación quedó guardada en Supabase/)).toBeInTheDocument()
    expect(historyQuery.select).toHaveBeenCalledWith('id, role, content')

    fireEvent.click(screen.getByRole('button', { name: 'Borrar historial guardado' }))
    await waitFor(() => expect(historyQuery.delete).toHaveBeenCalled())
    expect(await screen.findByText('Se borró tu historial guardado de Supabase.')).toBeInTheDocument()
  })

  it('explains which migration is missing when Supabase has no history table', async () => {
    vi.clearAllMocks()
    const consentQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      not: vi.fn(),
      is: vi.fn(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({ data: { granted_at: '2026-01-01', revoked_at: null }, error: null }),
    }
    consentQuery.select.mockReturnValue(consentQuery)
    consentQuery.eq.mockReturnValue(consentQuery)
    consentQuery.not.mockReturnValue(consentQuery)
    consentQuery.is.mockReturnValue(consentQuery)
    let deleting = false
    const historyQuery = {
      select: vi.fn(() => {
        deleting = false
        return historyQuery
      }),
      delete: vi.fn(() => {
        deleting = true
        return historyQuery
      }),
      eq: vi.fn(() => historyQuery),
      order: vi.fn(() => historyQuery),
      then: (resolve: (value: { data: { id: string; role: string; content: string }[] | null; error: { code: string; message: string } | null }) => unknown) =>
        Promise.resolve(deleting
          ? { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.ai_chat_messages' in the schema cache" } }
          : { data: [{ id: 'saved-1', role: 'user', content: 'Historial anterior' }], error: null })
          .then(resolve),
    }
    mocks.from.mockImplementation((table: string) => table === 'ai_chat_messages' ? historyQuery : consentQuery)
    mocks.invoke.mockResolvedValue({
      data: { enabled: true, provider: 'gemini', consentVersion: AI_CONSENT_VERSION, hasPersonalKey: true },
      error: null,
    })

    renderAssistant()
    expect(await screen.findByText('Historial anterior')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Borrar historial guardado' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/202612300006_ai_chat_history\.sql/)
  })
})
