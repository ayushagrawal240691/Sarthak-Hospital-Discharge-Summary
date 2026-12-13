// Talks to the AI service. Any service with an OpenAI-style "chat completions" address works
// (Cloudflare Workers AI by default; see docs/AI_SETUP.md). No automatic retries, except the one below.
import type { ErrorCode } from './http.ts'

export interface AiSettings {
  baseUrl: string
  apiKey: string
  model: string
}

export type Content =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }

export interface Message {
  role: 'system' | 'user'
  content: string | Content[]
}

export interface AskInput {
  messages: Message[]
  /** JSON Schema the answer must follow. */
  schema: Record<string, unknown>
  schemaName: string
  maxTokens: number
  /** Give up after this long, in milliseconds (both tries together). */
  timeoutMs: number
}

export type AskResult = { ok: true; data: unknown } | { ok: false; error: ErrorCode }

/** Some models think out loud in <think> tags; drop that, then read the JSON object. */
export function parseJsonAnswer(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('no JSON object in the answer')
  return JSON.parse(cleaned.slice(start, end + 1))
}

/** Cloudflare's free plan stops for the day after 10,000 "Neurons"; its error mentions them. */
function isDailyAllowance(detail: string): boolean {
  return /neuron|daily free allocation|\b4006\b/i.test(detail)
}

function errorFor(status: number, detail: string): ErrorCode {
  if (status === 401 || status === 403) return 'ai_bad_key'
  if (status === 429 && isDailyAllowance(detail)) return 'ai_quota'
  if (status === 429) return 'ai_busy'
  if (status === 408 || status === 504) return 'ai_slow'
  if (status === 413) return 'bad_input'
  return 'ai_failed'
}

/**
 * Ask the AI, requiring an answer in the exact shape of `schema` (strict "structured output").
 * If the service rejects that request format (HTTP 400), try once more with plain JSON mode, no
 * reasoning setting and the older "max_tokens" name: the prompt still describes the shape, and
 * the server tidies the answer.
 */
export async function askAi(settings: AiSettings, input: AskInput, fetchImpl: typeof fetch = fetch): Promise<AskResult> {
  const deadline = Date.now() + input.timeoutMs
  const base = { model: settings.model, messages: input.messages, temperature: 0 }
  const tries = [
    {
      ...base,
      max_completion_tokens: input.maxTokens,
      reasoning_effort: 'low',
      response_format: { type: 'json_schema', json_schema: { name: input.schemaName, strict: true, schema: input.schema } },
    },
    // The older names only, in case the service doesn't know the newer ones.
    { ...base, max_tokens: input.maxTokens, response_format: { type: 'json_object' } },
  ]

  for (let i = 0; i < tries.length; i++) {
    const left = deadline - Date.now()
    if (left <= 0) return { ok: false, error: 'ai_slow' }
    const started = Date.now()
    let res: Response
    try {
      res = await fetchImpl(`${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(tries[i]),
        signal: AbortSignal.timeout(left),
      })
    } catch (e) {
      const name = (e as Error)?.name
      const slow = name === 'TimeoutError' || name === 'AbortError'
      console.error(JSON.stringify({ where: 'ai', model: settings.model, try: i + 1, ms: Date.now() - started, note: slow ? 'gave up waiting' : `could not reach the AI (${name})` }))
      return { ok: false, error: slow ? 'ai_slow' : 'ai_failed' }
    }

    if (res.status === 400 && i === 0) {
      const detail = (await res.text().catch(() => '')).slice(0, 300)
      console.warn(JSON.stringify({ where: 'ai', note: 'strict format refused, trying JSON mode', detail }))
      continue
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 2000)
      console.error(JSON.stringify({ where: 'ai', status: res.status, detail: detail.slice(0, 300) }))
      return { ok: false, error: errorFor(res.status, detail) }
    }

    const body = await res.json().catch(() => null) as {
      choices?: { message?: { content?: unknown } }[]
      usage?: Record<string, unknown>
    } | null
    // Log the model and token counts (no patient content), to keep an eye on the free allowance.
    console.log(JSON.stringify({ where: 'ai', model: settings.model, try: i + 1, ms: Date.now() - started, usage: body?.usage ?? null }))

    const content = body?.choices?.[0]?.message?.content
    try {
      if (content && typeof content === 'object') return { ok: true, data: content }
      return { ok: true, data: parseJsonAnswer(String(content ?? '')) }
    } catch {
      console.error(JSON.stringify({ where: 'ai', note: 'answer was not valid JSON' }))
      return { ok: false, error: 'ai_failed' }
    }
  }
  return { ok: false, error: 'ai_failed' }
}
