// Shared web-request helpers for every server function.

/** Only the app's own web addresses may call the functions from a browser. */
export const ALLOWED_ORIGINS = [
  'https://ayushagrawal240691.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

/** The answers the app understands. Each has a friendly message in the app. */
export type ErrorCode =
  | 'wrong_code'
  | 'too_many_attempts'
  | 'daily_limit'
  | 'bad_input'
  | 'ai_not_set_up'
  | 'ai_bad_key'
  | 'ai_busy'
  | 'ai_quota'
  | 'ai_slow'
  | 'ai_failed'
  | 'not_allowed'

const STATUS: Record<ErrorCode, number> = {
  wrong_code: 401,
  too_many_attempts: 429,
  daily_limit: 429,
  bad_input: 400,
  ai_not_set_up: 503,
  ai_bad_key: 503,
  ai_busy: 503,
  ai_quota: 429,
  ai_slow: 504,
  ai_failed: 502,
  not_allowed: 403,
}

export function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  })
}

export function fail(code: ErrorCode, origin: string | null): Response {
  return json({ error: code }, STATUS[code], origin)
}

/**
 * The first checks for every request: browser pre-flight, allowed address, POST only.
 * Returns a finished Response to send back, or null to carry on.
 */
export function gate(req: Request): Response | null {
  const origin = req.headers.get('origin')
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return fail('not_allowed', origin)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) })
  if (req.method !== 'POST') return fail('bad_input', origin)
  return null
}

/** The phone's internet address, passed on so wrong-code counting stays per phone. */
export function clientIp(req: Request): string {
  const first = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
  return first || req.headers.get('cf-connecting-ip') || ''
}
