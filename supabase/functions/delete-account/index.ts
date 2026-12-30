import { createClient } from 'npm:@supabase/supabase-js@2'

const DEFAULT_ORIGINS = ['https://plan-duo-iota.vercel.app']

function allowedOrigins() {
  const configured = Deno.env.get('DELETE_ACCOUNT_ALLOWED_ORIGINS')
  return configured
    ? configured.split(',').map((origin) => origin.trim()).filter(Boolean)
    : DEFAULT_ORIGINS
}

function corsHeaders(origin: string | null) {
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  })
  if (origin && allowedOrigins().includes(origin)) headers.set('Access-Control-Allow-Origin', origin)
  return headers
}

function jsonResponse(origin: string | null, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) })
}

function getSessionId(token: string) {
  try {
    const encoded = token.split('.')[1]
    if (!encoded) return null
    const base64 = encoded.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=')
    const claims = JSON.parse(atob(base64)) as { session_id?: unknown }
    return typeof claims.session_id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(claims.session_id)
      ? claims.session_id
      : null
  } catch {
    return null
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  if (origin && !allowedOrigins().includes(origin)) {
    return new Response('Forbidden origin', { status: 403 })
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) })
  }
  if (request.method !== 'POST') return jsonResponse(origin, { code: 'method_not_allowed' }, 405)

  const authorization = request.headers.get('authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return jsonResponse(origin, { code: 'unauthorized' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')
  if (!url || !publicKey || !serviceKey) {
    console.error('Account deletion secrets are not configured.')
    return jsonResponse(origin, { code: 'service_unavailable' }, 503)
  }

  const userClient = createClient(url, publicKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: authData, error: authError } = await userClient.auth.getUser(token)
  if (authError || !authData.user) return jsonResponse(origin, { code: 'unauthorized' }, 401)

  const sessionId = getSessionId(token)
  if (!sessionId) {
    return jsonResponse(origin, { code: 'recent_authentication_required' }, 401)
  }

  if (Number(request.headers.get('content-length') ?? '0') > 256) {
    return jsonResponse(origin, { code: 'invalid_request' }, 413)
  }
  let body: unknown
  try {
    const rawBody = await request.text()
    if (new TextEncoder().encode(rawBody).length > 256) return jsonResponse(origin, { code: 'invalid_request' }, 413)
    body = JSON.parse(rawBody)
  } catch {
    return jsonResponse(origin, { code: 'invalid_request' }, 400)
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    (body as Record<string, unknown>).confirmation !== 'ELIMINAR'
  ) {
    return jsonResponse(origin, { code: 'confirmation_required' }, 400)
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error: cleanupError } = await admin.rpc('delete_account_data', {
    p_user_id: authData.user.id,
    p_session_id: sessionId,
  })
  if (cleanupError) {
    if (cleanupError.message.includes('Recent authentication required')) {
      return jsonResponse(origin, { code: 'recent_authentication_required' }, 401)
    }
    console.error('Account data cleanup failed.', cleanupError.message)
    return jsonResponse(origin, { code: 'data_cleanup_failed' }, 503)
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(authData.user.id)
  if (deleteError) {
    console.error('Auth account deletion failed.', deleteError.message)
    return jsonResponse(origin, { code: 'auth_deletion_failed' }, 503)
  }
  return jsonResponse(origin, { deleted: true })
})
