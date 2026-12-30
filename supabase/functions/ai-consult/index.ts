import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  AI_CONSENT_VERSION,
  AI_SYSTEM_INSTRUCTION,
  isAiTopic,
  topicPrompt,
  type AiProviderName,
} from '../_shared/ai-contract.ts'
import {
  AiProviderError,
  generateWithGemini,
  generateWithGroq,
} from '../_shared/ai-providers.ts'

const DEFAULT_ORIGINS = [
  'https://plan-duo-iota.vercel.app',
]

type ProviderSettings = {
  provider: AiProviderName | null
  model: string | null
  apiKey: string | null
  enabled: boolean
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function providerSettings(): ProviderSettings {
  const providerValue = Deno.env.get('AI_PROVIDER')?.trim() ?? 'disabled'
  if (providerValue !== 'gemini' && providerValue !== 'groq') {
    return { provider: null, model: null, apiKey: null, enabled: false }
  }
  const model = Deno.env.get(providerValue === 'gemini' ? 'GEMINI_MODEL' : 'GROQ_MODEL')?.trim() ?? ''
  const apiKey = Deno.env.get(providerValue === 'gemini' ? 'GEMINI_API_KEY' : 'GROQ_API_KEY')?.trim() ?? ''
  return {
    provider: providerValue,
    model: model || null,
    apiKey: apiKey || null,
    enabled: Boolean(model && apiKey),
  }
}

function positiveLimit(name: string, fallback: number, max: number) {
  const raw = Deno.env.get(name)
  if (!raw) return fallback
  const parsed = Number(raw)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error(`Invalid ${name} configuration`)
  }
  return parsed
}

function allowedOrigins() {
  const configured = Deno.env.get('AI_ALLOWED_ORIGINS')
  return configured
    ? configured.split(',').map((origin) => origin.trim()).filter(Boolean)
    : DEFAULT_ORIGINS
}

function corsHeaders(origin: string | null) {
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  })
  if (origin && allowedOrigins().includes(origin)) headers.set('Access-Control-Allow-Origin', origin)
  return headers
}

function jsonResponse(
  origin: string | null,
  body: Record<string, unknown>,
  status = 200,
) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) })
}

function supabaseKeys() {
  const url = Deno.env.get('SUPABASE_URL')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')
  if (!url || !publishableKey || !secretKey) throw new Error('Supabase function secrets are not configured')
  return { url, publishableKey, secretKey }
}

async function authenticatedClient(request: Request) {
  const authorization = request.headers.get('authorization')
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!bearer) return { client: null, userId: null, error: 'unauthorized' as const }

  const { url, publishableKey } = supabaseKeys()
  const client = createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${bearer}` } },
  })
  const { data, error } = await client.auth.getUser(bearer)
  if (error || !data.user) return { client: null, userId: null, error: 'unauthorized' as const }
  return { client, userId: data.user.id, error: null }
}

async function activeHousehold(client: SupabaseClient, userId: string) {
  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('current_household_id')
    .eq('id', userId)
    .maybeSingle()
  if (profileError) throw new Error('Could not verify the current household')
  if (!profile?.current_household_id) return null

  const { data: membership, error: membershipError } = await client
    .from('household_members')
    .select('household_id')
    .eq('household_id', profile.current_household_id)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle()
  if (membershipError) throw new Error('Could not verify household membership')
  return membership?.household_id ?? null
}

async function hasConsent(client: SupabaseClient, userId: string, provider: AiProviderName) {
  const { data, error } = await client
    .from('ai_consents')
    .select('granted_at, revoked_at')
    .eq('user_id', userId)
    .eq('provider', provider)
    .eq('consent_version', AI_CONSENT_VERSION)
    .not('granted_at', 'is', null)
    .is('revoked_at', null)
    .maybeSingle()
  if (error) throw new Error('Could not verify AI consent')
  return Boolean(data)
}

async function reserveRequest(
  admin: SupabaseClient,
  userId: string,
  householdId: string,
  provider: AiProviderName,
  model: string,
) {
  const dailyCap = positiveLimit('AI_DAILY_REQUEST_CAP', 3, 100)
  const monthlyCap = positiveLimit('AI_MONTHLY_HOUSEHOLD_CAP', 5, 100)
  const { data, error } = await admin.rpc('reserve_ai_request', {
    p_user_id: userId,
    p_household_id: householdId,
    p_provider: provider,
    p_model: model,
    p_consent_version: AI_CONSENT_VERSION,
    p_daily_cap: dailyCap,
    p_monthly_cap: monthlyCap,
  })
  if (error) throw new Error('Could not reserve AI quota')
  return typeof data === 'string' ? data : null
}

async function updateUsage(
  admin: SupabaseClient,
  usageId: string,
  userId: string,
  status: string,
  tokensIn: number | null = null,
  tokensOut: number | null = null,
) {
  const { error } = await admin.from('ai_usage')
    .update({ status, tokens_in: tokensIn, tokens_out: tokensOut })
    .eq('id', usageId)
    .eq('user_id', userId)
  if (error) throw new Error('Could not update AI usage')
}

function safeErrorStatus(error: AiProviderError) {
  return error.code === 'rate_limited' ? 429 : 503
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  const origins = allowedOrigins()
  if (origin && !origins.includes(origin)) return new Response('Forbidden origin', { status: 403 })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) })
  if (request.method !== 'GET' && request.method !== 'POST') {
    return jsonResponse(origin, { code: 'method_not_allowed' }, 405)
  }

  try {
    const auth = await authenticatedClient(request)
    if (auth.error || !auth.client || !auth.userId) {
      return jsonResponse(origin, { code: 'unauthorized' }, 401)
    }

    const settings = providerSettings()
    if (request.method === 'GET') {
      return jsonResponse(origin, {
        consentVersion: AI_CONSENT_VERSION,
        enabled: settings.enabled,
        provider: settings.provider,
      })
    }

    const contentLength = Number(request.headers.get('content-length') ?? '0')
    if (contentLength > 1024) return jsonResponse(origin, { code: 'invalid_request' }, 413)
    let body: unknown
    try {
      const rawBody = await request.text()
      if (new TextEncoder().encode(rawBody).length > 1024) {
        return jsonResponse(origin, { code: 'invalid_request' }, 413)
      }
      body = JSON.parse(rawBody)
    } catch {
      return jsonResponse(origin, { code: 'invalid_request' }, 400)
    }

    const bodyObject = asRecord(body)
    if (!bodyObject || Object.keys(bodyObject).length !== 1 || !isAiTopic(bodyObject.topic)) {
      return jsonResponse(origin, { code: 'invalid_topic' }, 400)
    }
    const topic = bodyObject.topic
    if (!settings.enabled || !settings.provider || !settings.model || !settings.apiKey) {
      return jsonResponse(origin, { code: 'provider_disabled' }, 503)
    }

    const householdId = await activeHousehold(auth.client, auth.userId)
    if (!householdId) return jsonResponse(origin, { code: 'active_household_required' }, 403)
    if (!await hasConsent(auth.client, auth.userId, settings.provider)) {
      return jsonResponse(origin, { code: 'consent_required' }, 403)
    }

    const { url, secretKey } = supabaseKeys()
    const admin = createClient(url, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const usageId = await reserveRequest(admin, auth.userId, householdId, settings.provider, settings.model)
    if (!usageId) return jsonResponse(origin, { code: 'quota_exhausted' }, 429)

    try {
      const maxInputTokens = positiveLimit('AI_MAX_INPUT_TOKENS', 1200, 4000)
      const prompt = `${AI_SYSTEM_INSTRUCTION}\n${topicPrompt(topic)}`
      if (new TextEncoder().encode(prompt).length > maxInputTokens) {
        await updateUsage(admin, usageId, auth.userId, 'failed')
        return jsonResponse(origin, { code: 'prompt_limit_exceeded' }, 500)
      }
      const maxOutputTokens = positiveLimit('AI_MAX_OUTPUT_TOKENS', 300, 600)
      const providerRequest = {
        apiKey: settings.apiKey,
        model: settings.model,
        topic,
        maxOutputTokens,
      }
      const result = settings.provider === 'gemini'
        ? await generateWithGemini(providerRequest)
        : await generateWithGroq(providerRequest)
      await updateUsage(admin, usageId, auth.userId, 'success', result.tokensIn, result.tokensOut)
      return jsonResponse(origin, {
        explanation: result.explanation,
        provider: settings.provider,
      })
    } catch (error) {
      try {
        await updateUsage(
          admin,
          usageId,
          auth.userId,
          error instanceof AiProviderError && error.code === 'rate_limited' ? 'rate_limited' : 'failed',
        )
      } catch {
        console.error('AI usage status could not be updated.')
      }
      if (error instanceof AiProviderError) {
        return jsonResponse(origin, { code: error.code }, safeErrorStatus(error))
      }
      console.error('AI request failed.')
      return jsonResponse(origin, { code: 'provider_unavailable' }, 503)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'AI configuration error.')
    return jsonResponse(origin, { code: 'service_unavailable' }, 503)
  }
})
