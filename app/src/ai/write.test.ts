import { afterEach, describe, expect, it, vi } from 'vitest'
import { template } from '../summary/config'
import type { Page } from './readApi'
import { hasFindings, makeWriter, WRITE_TIMEOUT_MS, writeDraft, type Writer } from './writeApi'

const page: Page = { photo: 1, kind: 'prescription', date: '', title: '', findings: [{ type: 'diagnosis', label: '', text: 'Sample diagnosis', unsure: '' }] }

describe('the summary writer', () => {
  afterEach(() => vi.useRealTimers())

  it('sends the code, the template sections and what was read to write-summary', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ summary: { diagnosis: { items: [{ text: 'X' }] } } }))
    const w = makeWriter('https://db.test', 'pub-key', fetchImpl as unknown as typeof fetch)
    expect(await w.writeSummary('NURSE42', template.sections, [page])).toEqual({ diagnosis: { items: [{ text: 'X' }] } })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://db.test/functions/v1/write-summary')
    expect(JSON.parse(String(init.body))).toEqual({ code: 'NURSE42', sections: template.sections, pages: [page] })
  })

  it('turns server answers into friendly errors', async () => {
    for (const [reply, code] of [
      [Response.json({ error: 'ai_quota' }, { status: 429 }), 'ai_quota'],
      [Response.json({ ok: true }), 'ai_failed'],
      [new Response('not found', { status: 404 }), 'ai_not_set_up'],
    ] as const) {
      const w = makeWriter('https://db.test', 'k', (async () => reply) as unknown as typeof fetch)
      await expect(w.writeSummary('X', [], [page])).rejects.toMatchObject({ code })
    }
  })

  it('returns the draft in the template shape', async () => {
    const w: Writer = { writeSummary: async () => ({ diagnosis: { items: [{ text: 'Sample diagnosis', from: [1] }] }, nonsense: 1 }) }
    const s = await writeDraft(w, 'X', template, [page], new AbortController().signal)
    expect(Object.keys(s)).toEqual(template.sections.map((d) => d.id))
    expect(s.diagnosis.items).toEqual([{ text: 'Sample diagnosis', from: [1] }])
  })

  it('gives up when writing takes too long', async () => {
    vi.useFakeTimers()
    const w: Writer = {
      writeSummary: (_c, _s, _p, signal) => new Promise((_r, reject) => signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))),
    }
    const run = writeDraft(w, 'X', template, [page], new AbortController().signal).catch((e) => e)
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS + 10)
    expect(await run).toMatchObject({ code: 'ai_slow' })
  })

  it('Cancel is passed through as a Cancel', async () => {
    const ctrl = new AbortController()
    const w: Writer = {
      writeSummary: (_c, _s, _p, signal) => new Promise((_r, reject) => signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))),
    }
    const run = writeDraft(w, 'X', template, [page], ctrl.signal)
    ctrl.abort()
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('knows when nothing was read', () => {
    expect(hasFindings([page])).toBe(true)
    expect(hasFindings([{ ...page, findings: [] }])).toBe(false)
  })
})
