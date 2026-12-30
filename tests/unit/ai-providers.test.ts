import { describe, expect, it } from 'vitest'
import { AiProviderError, generateWithGemini, generateWithGroq, parseAiExplanation } from '../../supabase/functions/_shared/ai-providers'

const explanation = {
  summary: 'Revisa tus compromisos antes de decidir.',
  reasons: ['Las fechas de pago afectan el dinero disponible.'],
  alternatives: ['Compara el costo completo.'],
  assumptions: ['La explicación es general.'],
  warnings: [],
}

function fetchResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('AI provider adapters', () => {
  it('sends Gemini only a fixed educational topic and parses its structured output', async () => {
    let requestUrl = ''
    let requestBody = ''
    const fetcher: typeof fetch = async (input, init) => {
      requestUrl = String(input)
      requestBody = String(init?.body)
      return fetchResponse({
        candidates: [{ content: { parts: [{ text: JSON.stringify(explanation) }] } }],
        usageMetadata: { promptTokenCount: 34, candidatesTokenCount: 28 },
      })
    }

    const result = await generateWithGemini({
      apiKey: 'server-only-key',
      model: 'configured-model',
      topic: 'purchase_checklist',
      maxOutputTokens: 200,
      fetcher,
    })

    expect(new URL(requestUrl).searchParams.get('key')).toBe('server-only-key')
    expect(requestBody).toContain('Tema educativo solicitado')
    expect(requestBody).not.toContain('saldo')
    expect(result.explanation).toEqual(explanation)
    expect(result.tokensIn).toBe(34)
  })

  it('uses the Groq chat API and does not accept arbitrary user text', async () => {
    let requestUrl = ''
    let requestInit: RequestInit | undefined
    const fetcher: typeof fetch = async (input, init) => {
      requestUrl = String(input)
      requestInit = init
      return fetchResponse({
        choices: [{ message: { content: JSON.stringify(explanation) } }],
        usage: { prompt_tokens: 31, completion_tokens: 24 },
      })
    }

    const result = await generateWithGroq({
      apiKey: 'server-only-key',
      model: 'configured-model',
      topic: 'budget_basics',
      maxOutputTokens: 200,
      fetcher,
    })

    expect(requestUrl).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(new Headers(requestInit?.headers).get('authorization')).toBe('Bearer server-only-key')
    expect(String(requestInit?.body)).toContain('Tema educativo solicitado')
    expect(result.tokensOut).toBe(24)
  })

  it('rejects generated numeric claims and maps provider throttling to a safe error', async () => {
    expect(() => parseAiExplanation({
      ...explanation,
      summary: 'Ahorra 20% de tus ingresos.',
    })).toThrow(AiProviderError)

    const throttledFetch: typeof fetch = async () => fetchResponse({}, 429)
    await expect(generateWithGroq({
      apiKey: 'server-only-key',
      model: 'configured-model',
      topic: 'debt_basics',
      maxOutputTokens: 200,
      fetcher: throttledFetch,
    })).rejects.toMatchObject({ code: 'rate_limited' })
  })
})
