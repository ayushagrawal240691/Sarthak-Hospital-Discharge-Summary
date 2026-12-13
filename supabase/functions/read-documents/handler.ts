// The steps of "read-documents", with its outside connections passed in so tests can fake them.
import { askAi, type AiSettings } from '../_shared/ai.ts'
import { clientIp, fail, gate, json } from '../_shared/http.ts'
import { claimAiUse } from '../_shared/staff.ts'
import { buildMessages, PAGES_SCHEMA, parseRequest, tidyPages } from './read.ts'

/** Cloudflare Workers AI, with an open vision model. Changed only via the settings in docs/AI_SETUP.md. */
export const DEFAULT_MODEL = '@cf/qwen/qwen3.8-27b'
export const DEFAULT_DAILY_PHOTO_LIMIT = 400
const MAX_BODY_CHARS = 7_000_000

export interface Env {
  get(name: string): string | undefined
}

/**
 * Where the AI lives: AI_BASE_URL if set, otherwise Cloudflare's OpenAI-style address for the
 * account in CLOUDFLARE_ACCOUNT_ID (a 32-character code). Empty when neither is usable.
 */
export function aiBaseUrl(env: Env): string {
  const own = env.get('AI_BASE_URL')?.trim()
  if (own) return own
  const account = env.get('CLOUDFLARE_ACCOUNT_ID')?.trim() ?? ''
  if (!/^[0-9a-f]{32}$/i.test(account)) return ''
  return `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`
}

export async function handleRead(req: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const stop = gate(req)
  if (stop) return stop
  const origin = req.headers.get('origin')

  const raw = await req.text().catch(() => '')
  if (raw.length > MAX_BODY_CHARS) return fail('bad_input', origin)
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return fail('bad_input', origin)
  }
  const input = parseRequest(body)
  if (!input) return fail('bad_input', origin)

  const ai: AiSettings = {
    baseUrl: aiBaseUrl(env),
    apiKey: env.get('AI_API_KEY') ?? '',
    model: env.get('AI_VISION_MODEL') || DEFAULT_MODEL,
  }
  const supabaseUrl = env.get('SUPABASE_URL') ?? ''
  const apiKey = req.headers.get('apikey') || env.get('SUPABASE_ANON_KEY') || ''
  if (!ai.apiKey || !ai.baseUrl || !supabaseUrl || !apiKey) return fail('ai_not_set_up', origin)

  const limit = Number(env.get('DAILY_PHOTO_LIMIT')) || DEFAULT_DAILY_PHOTO_LIMIT
  const claim = await claimAiUse({
    supabaseUrl,
    apiKey,
    code: input.code,
    kind: 'photos',
    amount: input.photos.length,
    dailyLimit: limit,
    clientIp: clientIp(req),
  }, fetchImpl)
  if (!claim.ok) return fail(claim.error, origin)

  const answer = await askAi(ai, {
    messages: buildMessages(input.photos),
    schema: PAGES_SCHEMA,
    schemaName: 'pages',
    // The app sends one photo per request; up to 3 are still accepted.
    maxTokens: 3000 * input.photos.length,
    // Supabase stops a function after 150 s; the app waits 125 s.
    timeoutMs: 115_000,
  }, fetchImpl)
  if (!answer.ok) return fail(answer.error, origin)

  return json({ pages: tidyPages(answer.data, input.photos.map((p) => p.n)) }, 200, origin)
}
