import { assert, assertEquals } from 'jsr:@std/assert@1'
import { DEFAULT_MODEL, handleRead } from './handler.ts'

const APP = 'https://ayushagrawal240691.github.io'
const ACCOUNT = '0123456789abcdef0123456789abcdef'
const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
const GOOD_ANSWER = { pages: [{ photo: 1, kind: 'prescription', date: '', title: 'Rx', findings: [{ type: 'discharge_medicine', label: 'Tab Pan 40', text: '1-0-0 x 15 days', unsure: '' }] }] }

function env(over: Record<string, string> = {}) {
  const vals: Record<string, string> = { SUPABASE_URL: 'https://db.test', AI_API_KEY: 'test-ai-key', CLOUDFLARE_ACCOUNT_ID: ACCOUNT, ...over }
  return { get: (k: string) => vals[k] }
}

interface Seen {
  url: string
  headers: Headers
  body: Record<string, unknown>
}

/** A pretend database and AI service. `claim` is what claim_ai_use answers; `ai` the AI's replies in turn. */
function fakeNet(claim: unknown, ai: (Response | Error)[] = []) {
  const seen: Seen[] = []
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    seen.push({ url, headers: new Headers(init?.headers), body: JSON.parse(String(init?.body ?? '{}')) })
    if (url.endsWith('/rest/v1/rpc/claim_ai_use')) return Response.json(claim)
    const next = ai.shift()
    if (!next) throw new Error('no more AI replies')
    if (next instanceof Error) throw next
    return next
  }) as typeof fetch
  return { fetchImpl, seen }
}

const aiReply = (content: unknown) => Response.json({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }], usage: { total_tokens: 10 } })

function request(body: unknown, opts: { origin?: string; method?: string } = {}) {
  return new Request('https://fn.test/read-documents', {
    method: opts.method ?? 'POST',
    headers: { origin: opts.origin ?? APP, apikey: 'public-key', 'x-forwarded-for': '1.2.3.4, 10.0.0.1' },
    body: opts.method === 'OPTIONS' || opts.method === 'GET' ? undefined : JSON.stringify(body),
  })
}

const GOOD = { code: 'NURSE42', photos: [{ n: 1, image: IMG }] }

Deno.test('answers the browser pre-flight for the app only', async () => {
  const ok = await handleRead(request(null, { method: 'OPTIONS' }), env())
  assertEquals(ok.status, 204)
  assertEquals(ok.headers.get('access-control-allow-origin'), APP)
  const other = await handleRead(request(GOOD, { origin: 'https://evil.example' }), env())
  assertEquals(other.status, 403)
})

Deno.test('POST only', async () => {
  assertEquals((await handleRead(request(null, { method: 'GET' }), env())).status, 400)
})

Deno.test('bad input is refused before anything is counted or sent', async () => {
  const net = fakeNet({ result: 'ok' })
  const res = await handleRead(request({ code: 'NURSE42', photos: [] }), env(), net.fetchImpl)
  assertEquals(await res.json(), { error: 'bad_input' })
  assertEquals(net.seen.length, 0)
})

Deno.test('says the AI is not set up when the key or account is missing or wrong', async () => {
  const cases: Record<string, string>[] = [{ AI_API_KEY: '' }, { CLOUDFLARE_ACCOUNT_ID: '' }, { CLOUDFLARE_ACCOUNT_ID: 'abc/../x' }]
  for (const over of cases) {
    const net = fakeNet({ result: 'ok' })
    const res = await handleRead(request(GOOD), env(over), net.fetchImpl)
    assertEquals(await res.json(), { error: 'ai_not_set_up' }, JSON.stringify(over))
    assertEquals(net.seen.length, 0)
  }
})

Deno.test('checks the code and limit first, passing on the phone address', async () => {
  for (const [claim, error] of [
    [{ error: 'wrong_code' }, 'wrong_code'],
    [{ error: 'too_many_attempts' }, 'too_many_attempts'],
    [{ result: 'limit' }, 'daily_limit'],
  ] as const) {
    const net = fakeNet(claim)
    const res = await handleRead(request(GOOD), env(), net.fetchImpl)
    assertEquals(await res.json(), { error }, error)
    assertEquals(net.seen.length, 1, 'the AI is not asked')
    assertEquals(net.seen[0].headers.get('x-forwarded-for'), '1.2.3.4')
    assertEquals(net.seen[0].headers.get('apikey'), 'public-key')
    assertEquals(net.seen[0].body, { p_code: 'NURSE42', p_kind: 'photos', p_amount: 1, p_daily_limit: 400 })
  }
})

Deno.test('uses DAILY_PHOTO_LIMIT when set', async () => {
  const net = fakeNet({ result: 'limit' })
  await handleRead(request(GOOD), env({ DAILY_PHOTO_LIMIT: '50' }), net.fetchImpl)
  assertEquals(net.seen[0].body.p_daily_limit, 50)
})

Deno.test('reads the photos and returns tidy pages', async () => {
  const net = fakeNet({ result: 'ok' }, [aiReply(GOOD_ANSWER)])
  const res = await handleRead(request(GOOD), env(), net.fetchImpl)
  assertEquals(res.status, 200)
  assertEquals(await res.json(), GOOD_ANSWER)
  const ai = net.seen[1]
  assertEquals(ai.url, `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/v1/chat/completions`)
  assertEquals(ai.headers.get('authorization'), 'Bearer test-ai-key')
  assertEquals(ai.body.model, DEFAULT_MODEL)
  assertEquals((ai.body.response_format as { type: string }).type, 'json_schema')
  assertEquals(ai.body.temperature, 0)
  assertEquals(ai.body.max_completion_tokens, 3000) // one photo
  assertEquals(ai.body.reasoning_effort, 'low')
})

Deno.test('another service and model can be set without code changes', async () => {
  const net = fakeNet({ result: 'ok' }, [aiReply(GOOD_ANSWER)])
  await handleRead(request(GOOD), env({ AI_BASE_URL: 'https://other.test/v1/', AI_VISION_MODEL: 'other/model', CLOUDFLARE_ACCOUNT_ID: '' }), net.fetchImpl)
  assertEquals(net.seen[1].url, 'https://other.test/v1/chat/completions')
  assertEquals(net.seen[1].body.model, 'other/model')
})

Deno.test('if the strict format is refused, tries once more in plain JSON mode', async () => {
  const net = fakeNet({ result: 'ok' }, [new Response('response_format not supported', { status: 400 }), aiReply(GOOD_ANSWER)])
  const res = await handleRead(request(GOOD), env(), net.fetchImpl)
  assertEquals(res.status, 200)
  assertEquals((net.seen[2].body.response_format as { type: string }).type, 'json_object')
  assert(!('reasoning_effort' in net.seen[2].body))
  assert(!('max_completion_tokens' in net.seen[2].body))
  assertEquals(net.seen[2].body.max_tokens, 3000)
})

Deno.test('turns AI service problems into clear answers', async () => {
  for (const [reply, error] of [
    [new Response('bad key', { status: 401 }), 'ai_bad_key'],
    [new Response('rate limited', { status: 429 }), 'ai_busy'],
    [new Response('{"errors":[{"code":4006,"message":"you have used up your daily free allocation of 10,000 neurons"}]}', { status: 429 }), 'ai_quota'],
    [new Response('oops', { status: 500 }), 'ai_failed'],
    [aiReply('sorry, I cannot help'), 'ai_failed'],
    [new DOMException('timed out', 'TimeoutError'), 'ai_slow'],
    [new TypeError('network down'), 'ai_failed'],
  ] as const) {
    const net = fakeNet({ result: 'ok' }, [reply])
    const res = await handleRead(request(GOOD), env(), net.fetchImpl)
    assertEquals(await res.json(), { error }, error)
  }
})

Deno.test('a second 400 is not retried again', async () => {
  const net = fakeNet({ result: 'ok' }, [new Response('no', { status: 400 }), new Response('still no', { status: 400 })])
  const res = await handleRead(request(GOOD), env(), net.fetchImpl)
  assertEquals(await res.json(), { error: 'ai_failed' })
  assertEquals(net.seen.length, 3)
})
