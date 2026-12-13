// The steps of "write-summary", with its outside connections passed in so tests can fake them.
import { askAi } from '../_shared/ai.ts'
import { clientIp, fail, gate, json } from '../_shared/http.ts'
import { aiSettings, type Env, numberSetting } from '../_shared/settings.ts'
import { claimAiUse } from '../_shared/staff.ts'
import { buildMessages, parseWriteRequest, summarySchema, tidySummary } from './write.ts'

export const DEFAULT_DAILY_SUMMARY_LIMIT = 40
const MAX_BODY_CHARS = 400_000

export async function handleWrite(req: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<Response> {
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
  const input = parseWriteRequest(body)
  if (!input) return fail('bad_input', origin)

  const ai = aiSettings(env, 'AI_WRITING_MODEL')
  const supabaseUrl = env.get('SUPABASE_URL') ?? ''
  const apiKey = req.headers.get('apikey') || env.get('SUPABASE_ANON_KEY') || ''
  if (!ai.apiKey || !ai.baseUrl || !supabaseUrl || !apiKey) return fail('ai_not_set_up', origin)

  const claim = await claimAiUse({
    supabaseUrl,
    apiKey,
    code: input.code,
    kind: 'summary',
    amount: 1,
    dailyLimit: numberSetting(env, 'DAILY_SUMMARY_LIMIT', DEFAULT_DAILY_SUMMARY_LIMIT),
    clientIp: clientIp(req),
  }, fetchImpl)
  if (!claim.ok) return fail(claim.error, origin)

  const answer = await askAi(ai, {
    messages: buildMessages(input),
    schema: summarySchema(input.sections),
    schemaName: 'discharge_summary',
    maxTokens: 6000,
    // Supabase stops a function after 150 s; the app waits 125 s.
    timeoutMs: 115_000,
  }, fetchImpl)
  if (!answer.ok) return fail(answer.error, origin)

  return json({ summary: tidySummary(answer.data, input.sections, input.pages.map((p) => p.photo)) }, 200, origin)
}
