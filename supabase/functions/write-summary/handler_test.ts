import { assert, assertEquals } from 'jsr:@std/assert@1'
import { DEFAULT_MODEL } from '../_shared/settings.ts'
import { handleWrite } from './handler.ts'
import { PAGES, SECTIONS } from './fixtures_test_data.ts'

const APP = 'https://ayushagrawal240691.github.io'
const ACCOUNT = '0123456789abcdef0123456789abcdef'
const GOOD = { code: 'NURSE42', sections: SECTIONS, pages: PAGES }
const ANSWER = {
  patient: { fields: { name: { text: 'Sample Patient', unsure: '', from: [1] }, ageSex: { text: '', unsure: '', from: [] } } },
  diagnosis: { items: [{ text: 'Right ureteric calculus', unsure: '', from: [2] }] },
  course: { items: [{ text: 'Recovered well.', unsure: '', from: [1] }] },
  investigations: { rows: [] },
}

function env(over: Record<string, string> = {}) {
  const vals: Record<string, string> = { SUPABASE_URL: 'https://db.test', AI_API_KEY: 'test-ai-key', CLOUDFLARE_ACCOUNT_ID: ACCOUNT, ...over }
  return { get: (k: string) => vals[k] }
}

interface Seen {
  url: string
  body: Record<string, unknown>
}

function fakeNet(claim: unknown, ai: Response[] = []) {
  const seen: Seen[] = []
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    seen.push({ url, body: JSON.parse(String(init?.body ?? '{}')) })
    if (url.endsWith('/rest/v1/rpc/claim_ai_use')) return Response.json(claim)
    const next = ai.shift()
    if (!next) throw new Error('no more AI replies')
    return next
  }) as typeof fetch
  return { fetchImpl, seen }
}

const aiReply = (content: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] })

function request(body: unknown, origin = APP) {
  return new Request('https://fn.test/write-summary', {
    method: 'POST',
    headers: { origin, apikey: 'public-key' },
    body: JSON.stringify(body),
  })
}

Deno.test('only the app may call it', async () => {
  assertEquals((await handleWrite(request(GOOD, 'https://evil.example'), env())).status, 403)
})

Deno.test('bad input is refused before anything is counted or sent', async () => {
  const net = fakeNet({ result: 'ok' })
  const res = await handleWrite(request({ ...GOOD, sections: [] }), env(), net.fetchImpl)
  assertEquals(await res.json(), { error: 'bad_input' })
  assertEquals(net.seen.length, 0)
})

Deno.test('says the AI is not set up when the key is missing', async () => {
  const net = fakeNet({ result: 'ok' })
  const res = await handleWrite(request(GOOD), env({ AI_API_KEY: '' }), net.fetchImpl)
  assertEquals(await res.json(), { error: 'ai_not_set_up' })
  assertEquals(net.seen.length, 0)
})

Deno.test('counts one summary against the daily limit, and stops at the limit', async () => {
  const net = fakeNet({ result: 'limit' })
  const res = await handleWrite(request(GOOD), env({ DAILY_SUMMARY_LIMIT: '5' }), net.fetchImpl)
  assertEquals(await res.json(), { error: 'daily_limit' })
  assertEquals(net.seen[0].body, { p_code: 'NURSE42', p_kind: 'summary', p_amount: 1, p_daily_limit: 5 })
})

Deno.test('a wrong code is passed on', async () => {
  const net = fakeNet({ error: 'wrong_code' })
  assertEquals(await (await handleWrite(request(GOOD), env(), net.fetchImpl)).json(), { error: 'wrong_code' })
})

Deno.test('writes the summary: text only, the template shape, tidied', async () => {
  const net = fakeNet({ result: 'ok' }, [aiReply(ANSWER)])
  const res = await handleWrite(request(GOOD), env(), net.fetchImpl)
  assertEquals(res.status, 200)
  const { summary } = await res.json()
  assertEquals(summary.patient.fields.name, { text: 'Sample Patient', from: [1] })
  assertEquals(summary.diagnosis.items, [{ text: 'Right ureteric calculus', from: [2] }])

  const ai = net.seen[1]
  assertEquals(ai.url, `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/v1/chat/completions`)
  assertEquals(ai.body.model, DEFAULT_MODEL)
  const format = ai.body.response_format as { type: string; json_schema: { name: string } }
  assertEquals(format.json_schema.name, 'discharge_summary')
  assert(!JSON.stringify(ai.body.messages).includes('data:image'), 'no photos are sent')
})

Deno.test('the writing model can be changed with a secret', async () => {
  const net = fakeNet({ result: 'ok' }, [aiReply(ANSWER)])
  await handleWrite(request(GOOD), env({ AI_WRITING_MODEL: '@cf/other/model' }), net.fetchImpl)
  assertEquals(net.seen[1].body.model, '@cf/other/model')
})

Deno.test('AI problems become clear answers', async () => {
  const net = fakeNet({ result: 'ok' }, [new Response('rate limited', { status: 429 })])
  assertEquals(await (await handleWrite(request(GOOD), env(), net.fetchImpl)).json(), { error: 'ai_busy' })
})
