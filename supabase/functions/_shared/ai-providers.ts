import {
  AI_SYSTEM_INSTRUCTION,
  type AiExplanation,
  type AiTopic,
  topicPrompt,
} from './ai-contract.ts'

export type AiProviderName = 'gemini' | 'groq'

export type AiProviderResult = {
  explanation: AiExplanation
  tokensIn: number | null
  tokensOut: number | null
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly code: 'rate_limited' | 'timeout' | 'unavailable' | 'invalid_response',
  ) {
    super(message)
    this.name = 'AiProviderError'
  }
}

type ProviderRequest = {
  apiKey: string
  model: string
  topic: AiTopic
  maxOutputTokens: number
  fetcher?: typeof fetch
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function safeTokenCount(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : null
}

function textList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 3) return null
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0 || item.length > 240) return null
    result.push(item.trim())
  }
  return result
}

export function parseAiExplanation(value: unknown): AiExplanation {
  const object = asRecord(value)
  if (!object || typeof object.summary !== 'string' || object.summary.trim().length === 0 || object.summary.length > 320) {
    throw new AiProviderError('El proveedor devolvió una respuesta inválida.', 'invalid_response')
  }

  const reasons = textList(object.reasons)
  const alternatives = textList(object.alternatives)
  const assumptions = textList(object.assumptions)
  const warnings = textList(object.warnings)
  const allText = [object.summary, ...(reasons ?? []), ...(alternatives ?? []), ...(assumptions ?? []), ...(warnings ?? [])]
  if (!reasons || !alternatives || !assumptions || !warnings || allText.some((text) => /\d|[$€£]|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text))) {
    throw new AiProviderError('El proveedor devolvió una respuesta fuera del formato educativo permitido.', 'invalid_response')
  }

  return {
    summary: object.summary.trim(),
    reasons,
    alternatives,
    assumptions,
    warnings,
  }
}

async function requestJson(url: string, init: RequestInit, fetcher: typeof fetch): Promise<unknown> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15_000)
  try {
    const response = await fetcher(url, { ...init, signal: controller.signal })
    if (!response.ok) {
      if (response.status === 429) throw new AiProviderError('Se alcanzó el límite del proveedor.', 'rate_limited')
      if (response.status >= 500) throw new AiProviderError('El proveedor no está disponible.', 'unavailable')
      throw new AiProviderError('El proveedor rechazó la consulta.', 'unavailable')
    }
    return await response.json() as unknown
  } catch (error) {
    if (error instanceof AiProviderError) throw error
    if (controller.signal.aborted) throw new AiProviderError('La consulta tardó demasiado.', 'timeout')
    throw new AiProviderError('No se pudo completar la consulta.', 'unavailable')
  } finally {
    clearTimeout(timeout)
  }
}

function geminiResponse(value: unknown): AiProviderResult {
  const root = asRecord(value)
  const usage = asRecord(root?.usageMetadata)
  const candidates = root?.candidates
  const candidate = Array.isArray(candidates) ? asRecord(candidates[0]) : null
  const content = asRecord(candidate?.content)
  const parts = content?.parts
  const firstText = Array.isArray(parts)
    ? parts.map(asRecord).find((part) => typeof part?.text === 'string')?.text
    : undefined
  if (typeof firstText !== 'string') throw new AiProviderError('El proveedor devolvió una respuesta vacía.', 'invalid_response')

  let parsed: unknown
  try {
    parsed = JSON.parse(firstText)
  } catch {
    throw new AiProviderError('El proveedor devolvió una respuesta inválida.', 'invalid_response')
  }
  return {
    explanation: parseAiExplanation(parsed),
    tokensIn: safeTokenCount(usage?.promptTokenCount),
    tokensOut: safeTokenCount(usage?.candidatesTokenCount),
  }
}

function groqResponse(value: unknown): AiProviderResult {
  const root = asRecord(value)
  const usage = asRecord(root?.usage)
  const choices = root?.choices
  const choice = Array.isArray(choices) ? asRecord(choices[0]) : null
  const message = asRecord(choice?.message)
  if (typeof message?.content !== 'string') throw new AiProviderError('El proveedor devolvió una respuesta vacía.', 'invalid_response')

  let parsed: unknown
  try {
    parsed = JSON.parse(message.content)
  } catch {
    throw new AiProviderError('El proveedor devolvió una respuesta inválida.', 'invalid_response')
  }
  return {
    explanation: parseAiExplanation(parsed),
    tokensIn: safeTokenCount(usage?.prompt_tokens),
    tokensOut: safeTokenCount(usage?.completion_tokens),
  }
}

export async function generateWithGemini(request: ProviderRequest): Promise<AiProviderResult> {
  const fetcher = request.fetcher ?? fetch
  const url = new URL(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(request.model)}:generateContent`)
  url.searchParams.set('key', request.apiKey)
  const result = await requestJson(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
      contents: [{ role: 'user', parts: [{ text: topicPrompt(request.topic) }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: request.maxOutputTokens,
        temperature: 0,
      },
    }),
  }, fetcher)
  return geminiResponse(result)
}

export async function generateWithGroq(request: ProviderRequest): Promise<AiProviderResult> {
  const fetcher = request.fetcher ?? fetch
  const result = await requestJson('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${request.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: request.model,
      messages: [
        { role: 'system', content: AI_SYSTEM_INSTRUCTION },
        { role: 'user', content: topicPrompt(request.topic) },
      ],
      max_completion_tokens: request.maxOutputTokens,
      response_format: { type: 'json_object' },
      temperature: 0,
    }),
  }, fetcher)
  return groqResponse(result)
}
