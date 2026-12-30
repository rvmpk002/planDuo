import { describe, expect, it } from 'vitest'
import { AiProviderError, generateWithGemini, generateWithGroq, parseAiAnswer } from '../../supabase/functions/_shared/ai-providers'

const answer = 'Revisa tus ingresos y compromisos por fecha. Después, asigna límites a los gastos opcionales.'

function fetchResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('AI provider adapters', () => {
  it('sends the user question to Gemini and parses its conversational response', async () => {
    let requestUrl = ''
    let requestBody = ''
    const fetcher: typeof fetch = async (input, init) => {
      requestUrl = String(input)
      requestBody = String(init?.body)
      return fetchResponse({
        candidates: [{ content: { parts: [{ text: answer }] } }],
        usageMetadata: { promptTokenCount: 34, candidatesTokenCount: 28 },
      })
    }

    const result = await generateWithGemini({
      apiKey: 'server-only-key',
      model: 'configured-model',
      question: '¿Cómo organizo un presupuesto?',
      maxOutputTokens: 200,
      fetcher,
    })

    expect(new URL(requestUrl).searchParams.get('key')).toBe('server-only-key')
    expect(requestBody).toContain('¿Cómo organizo un presupuesto?')
    expect(requestBody).toContain('No tienes acceso a movimientos')
    expect(result.answer).toBe(answer)
    expect(result.tokensIn).toBe(34)
  })

  it('uses the Groq chat API and includes the question as user content', async () => {
    let requestUrl = ''
    let requestInit: RequestInit | undefined
    const fetcher: typeof fetch = async (input, init) => {
      requestUrl = String(input)
      requestInit = init
      return fetchResponse({
        choices: [{ message: { content: answer } }],
        usage: { prompt_tokens: 31, completion_tokens: 24 },
      })
    }

    const result = await generateWithGroq({
      apiKey: 'server-only-key',
      model: 'configured-model',
      question: '¿Cómo priorizo mis pagos?',
      maxOutputTokens: 200,
      fetcher,
    })

    expect(requestUrl).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(new Headers(requestInit?.headers).get('authorization')).toBe('Bearer server-only-key')
    expect(String(requestInit?.body)).toContain('¿Cómo priorizo mis pagos?')
    expect(String(requestInit?.body)).toContain('No tienes acceso a movimientos')
    expect(result.answer).toBe(answer)
    expect(result.tokensOut).toBe(24)
  })

  it('rejects empty or excessive responses and maps provider throttling to a safe error', async () => {
    expect(() => parseAiAnswer('   ')).toThrow(AiProviderError)
    expect(() => parseAiAnswer('x'.repeat(3001))).toThrow(AiProviderError)

    const throttledFetch: typeof fetch = async () => fetchResponse({}, 429)
    await expect(generateWithGroq({
      apiKey: 'server-only-key',
      model: 'configured-model',
      question: '¿Qué es una tasa de interés?',
      maxOutputTokens: 200,
      fetcher: throttledFetch,
    })).rejects.toMatchObject({ code: 'rate_limited' })
  })
})
