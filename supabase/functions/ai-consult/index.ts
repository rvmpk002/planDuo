import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { AI_CONSENT_VERSION, AI_HISTORY_CONSENT_VERSION } from '../_shared/ai-contract.ts'
import { decryptAiCredential, encryptAiCredential, importCredentialEncryptionKey } from '../_shared/credential-crypto.ts'
import { AiProviderError, generateWithGemini } from '../_shared/ai-providers.ts'

const DEFAULT_ORIGINS = ['https://plan-duo-iota.vercel.app']
const AI_PROVIDER = 'gemini'

type ProviderSettings = {
  model: string | null
  encryptionKey: CryptoKey | null
  enabled: boolean
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

async function providerSettings(): Promise<ProviderSettings> {
  const model = Deno.env.get('GEMINI_MODEL')?.trim() ?? ''
  const encodedKey = Deno.env.get('AI_CREDENTIALS_ENCRYPTION_KEY')?.trim() ?? ''
  if (!model || !encodedKey) return { model: model || null, encryptionKey: null, enabled: false }

  const encryptionKey = await importCredentialEncryptionKey(encodedKey)
  return { model, encryptionKey, enabled: true }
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
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  })
  if (origin && allowedOrigins().includes(origin)) headers.set('Access-Control-Allow-Origin', origin)
  return headers
}

function jsonResponse(origin: string | null, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) })
}

function supabaseKeys() {
  const url = Deno.env.get('SUPABASE_URL')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')
  if (!url || !publishableKey || !secretKey) throw new Error('Supabase function secrets are not configured')
  return { url, publishableKey, secretKey }
}

function adminClient() {
  const { url, secretKey } = supabaseKeys()
  return createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false } })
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

async function readJsonBody(request: Request, maxBytes: number) {
  if (Number(request.headers.get('content-length') ?? '0') > maxBytes) return null
  try {
    const rawBody = await request.text()
    if (new TextEncoder().encode(rawBody).byteLength > maxBytes) return null
    return JSON.parse(rawBody) as unknown
  } catch {
    return null
  }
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

async function hasConsent(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from('ai_consents')
    .select('granted_at, revoked_at')
    .eq('user_id', userId)
    .eq('provider', AI_PROVIDER)
    .eq('consent_version', AI_CONSENT_VERSION)
    .not('granted_at', 'is', null)
    .is('revoked_at', null)
    .maybeSingle()
  if (error) throw new Error('Could not verify AI consent')
  return Boolean(data)
}

async function hasHistoryConsent(client: SupabaseClient, userId: string) {
  const { data, error } = await client
    .from('ai_consents')
    .select('granted_at, revoked_at')
    .eq('user_id', userId)
    .eq('provider', AI_PROVIDER)
    .eq('consent_version', AI_HISTORY_CONSENT_VERSION)
    .not('granted_at', 'is', null)
    .is('revoked_at', null)
    .maybeSingle()
  if (error) throw new Error('Could not verify AI history consent')
  return Boolean(data)
}

async function reserveRequest(
  admin: SupabaseClient,
  userId: string,
  householdId: string,
  model: string,
) {
  const dailyCap = positiveLimit('AI_DAILY_REQUEST_CAP', 3, 100)
  const monthlyCap = positiveLimit('AI_MONTHLY_USER_CAP', 5, 100)
  const { data, error } = await admin.rpc('reserve_ai_request', {
    p_user_id: userId,
    p_household_id: householdId,
    p_provider: AI_PROVIDER,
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
  if (error) {
    console.error('AI usage update failed.', error.code)
    throw new Error('Could not update AI usage')
  }
}

function safeErrorStatus(error: AiProviderError) {
  return error.code === 'rate_limited' ? 429 : 503
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  if (origin && !allowedOrigins().includes(origin)) return new Response('Forbidden origin', { status: 403 })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) })
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) {
    return jsonResponse(origin, { code: 'method_not_allowed' }, 405)
  }

  try {
    const auth = await authenticatedClient(request)
    if (auth.error || !auth.client || !auth.userId) return jsonResponse(origin, { code: 'unauthorized' }, 401)
    const userId = auth.userId
    const admin = adminClient()

    if (request.method === 'GET') {
      const settings = await providerSettings()
      const { data: credential, error } = await admin.from('user_ai_credentials')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle()
      if (error) {
        console.error('Personal AI credentials table could not be queried.', error.code)
        return jsonResponse(origin, { code: 'schema_not_ready' }, 503)
      }
      return jsonResponse(origin, {
        consentVersion: AI_CONSENT_VERSION,
        enabled: settings.enabled,
        provider: AI_PROVIDER,
        hasPersonalKey: Boolean(credential),
      })
    }

    if (request.method === 'DELETE') {
      const { error: consentError } = await admin.from('ai_consents')
        .update({ revoked_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('provider', AI_PROVIDER)
        .eq('consent_version', AI_CONSENT_VERSION)
      if (consentError) throw new Error('Could not revoke AI consent')
      const { error: credentialError } = await admin.from('user_ai_credentials').delete().eq('user_id', userId)
      if (credentialError) throw new Error('Could not remove personal AI credential')
      return jsonResponse(origin, { deleted: true })
    }

    const body = asRecord(await readJsonBody(request, 8192))
    if (!body) return jsonResponse(origin, { code: 'invalid_request' }, 400)

    if (request.method === 'PUT') {
      if (Object.keys(body).length !== 1 || typeof body.apiKey !== 'string' ||
        !body.apiKey.trim() || body.apiKey.trim().length > 512) {
        return jsonResponse(origin, { code: 'invalid_api_key' }, 400)
      }
      const settings = await providerSettings()
      if (!settings.enabled || !settings.encryptionKey) {
        return jsonResponse(origin, { code: 'credential_storage_unavailable' }, 503)
      }
      const encryptedApiKey = await encryptAiCredential(settings.encryptionKey, userId, body.apiKey.trim())
      const { error } = await admin.from('user_ai_credentials').upsert({
        user_id: userId,
        provider: AI_PROVIDER,
        encrypted_api_key: encryptedApiKey,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
      if (error) throw new Error('Could not save personal AI credential')
      return jsonResponse(origin, { saved: true })
    }

    if (Object.keys(body).length !== 1 || typeof body.question !== 'string' ||
      !body.question.trim() || body.question.trim().length > 1200) {
      return jsonResponse(origin, { code: 'invalid_question' }, 400)
    }
    const question = body.question.trim()
    const settings = await providerSettings()
    if (!settings.enabled || !settings.model || !settings.encryptionKey) {
      return jsonResponse(origin, { code: 'provider_disabled' }, 503)
    }

    const { data: credential, error: credentialError } = await admin.from('user_ai_credentials')
      .select('encrypted_api_key')
      .eq('user_id', userId)
      .maybeSingle()
    if (credentialError) throw new Error('Could not load personal AI credential')
    if (!credential?.encrypted_api_key) return jsonResponse(origin, { code: 'personal_key_required' }, 403)

    const householdId = await activeHousehold(auth.client, userId)
    if (!householdId) return jsonResponse(origin, { code: 'active_household_required' }, 403)
    if (!await hasConsent(auth.client, userId)) return jsonResponse(origin, { code: 'consent_required' }, 403)
    const saveHistory = await hasHistoryConsent(auth.client, userId)

    const maxOutputTokens = positiveLimit('AI_MAX_OUTPUT_TOKENS', 500, 600)
    let apiKey: string
    try {
      apiKey = await decryptAiCredential(settings.encryptionKey, userId, credential.encrypted_api_key)
    } catch {
      console.error('Personal AI credential could not be decrypted.')
      return jsonResponse(origin, { code: 'credential_decryption_failed' }, 503)
    }

    const usageId = await reserveRequest(admin, userId, householdId, settings.model)
    if (!usageId) return jsonResponse(origin, { code: 'quota_exhausted' }, 429)

    let failureStage: 'provider' | 'usage' = 'provider'
    try {
      const result = await generateWithGemini({
        apiKey,
        model: settings.model,
        question,
        maxOutputTokens,
      })
      failureStage = 'usage'
      await updateUsage(admin, usageId, userId, 'success', result.tokensIn, result.tokensOut)
      let historySaved = false
      if (saveHistory) {
        const { error: historyError } = await admin.from('ai_chat_messages').insert([
          { user_id: userId, role: 'user', content: question },
          { user_id: userId, role: 'assistant', content: result.answer },
        ])
        if (historyError) console.error('AI chat history could not be saved.', historyError.code)
        else historySaved = true
      }
      return jsonResponse(origin, { answer: result.answer, provider: AI_PROVIDER, historySaved })
    } catch (error) {
      try {
        await updateUsage(
          admin,
          usageId,
          userId,
          error instanceof AiProviderError && error.code === 'rate_limited' ? 'rate_limited' : 'failed',
        )
      } catch {
        console.error('AI usage status could not be updated.')
      }
      if (error instanceof AiProviderError) {
        return jsonResponse(origin, { code: error.code }, safeErrorStatus(error))
      }
      if (failureStage === 'credential') {
        console.error('Personal AI credential could not be decrypted.')
        return jsonResponse(origin, { code: 'credential_decryption_failed' }, 503)
      }
      if (failureStage === 'usage') {
        console.error('AI usage could not be recorded after provider response.')
        return jsonResponse(origin, { code: 'usage_tracking_failed' }, 503)
      }
      console.error('Personal AI request failed during provider execution.')
      return jsonResponse(origin, { code: 'provider_unavailable' }, 503)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'AI configuration error.')
    return jsonResponse(origin, { code: 'service_unavailable' }, 503)
  }
})
