import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Photo } from '../photo/types'
import { BATCH_TIMEOUT_MS, readAllPhotos } from './readAll'
import { AiError, makeReader, type Page, type Reader } from './readApi'
import { loadRead, saveRead } from './readStore'

const page = (n: number): Page => ({ photo: n, kind: 'other', date: '', title: '', findings: [] })

describe('read-documents client', () => {
  it('sends the code and photos to the server function with the public key', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ pages: [page(1)] }))
    const r = makeReader('https://db.test', 'pub-key', fetchImpl)
    expect(await r.readPhotos('NURSE42', [{ n: 1, image: 'data:image/jpeg;base64,AA==' }])).toEqual([page(1)])
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://db.test/functions/v1/read-documents')
    expect((init.headers as Record<string, string>).apikey).toBe('pub-key')
    expect(JSON.parse(String(init.body))).toEqual({ code: 'NURSE42', photos: [{ n: 1, image: 'data:image/jpeg;base64,AA==' }] })
  })

  it('turns server answers into friendly errors', async () => {
    const cases: [Response | Error, string][] = [
      [Response.json({ error: 'daily_limit' }, { status: 429 }), 'daily_limit'],
      [Response.json({ error: 'ai_quota' }, { status: 429 }), 'ai_quota'],
      [Response.json({ error: 'wrong_code' }, { status: 401 }), 'wrong_code'],
      [Response.json({ error: 'something_new' }, { status: 500 }), 'ai_failed'],
      [new Response('not found', { status: 404 }), 'ai_not_set_up'],
      [new Response('<html>', { status: 502 }), 'ai_failed'],
      [new TypeError('Failed to fetch'), 'offline'],
    ]
    for (const [reply, code] of cases) {
      const r = makeReader('https://db.test', 'k', async () => {
        if (reply instanceof Error) throw reply
        return reply
      })
      const err = await r.readPhotos('X', []).catch((e) => e)
      expect(err).toBeInstanceOf(AiError)
      expect(err.code).toBe(code)
      expect(err.message.length).toBeGreaterThan(10)
    }
  })

  it('lets a Cancel through unchanged', async () => {
    const r = makeReader('https://db.test', 'k', async () => {
      throw new DOMException('Cancelled', 'AbortError')
    })
    await expect(r.readPhotos('X', [])).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('reading all photos in batches', () => {
  afterEach(() => vi.useRealTimers())
  const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, blob: new Blob([String(i)]) }) as unknown as Photo)
  const toDataUrl = async (b: Blob) => `data:image/jpeg;base64,${btoa(await b.text())}`

  it('sends one photo per request, 3 at once, numbered 1…n, group after group', async () => {
    const seen: number[][] = []
    let inFlight = 0
    const mostAtOnce: number[] = []
    const reader: Reader = {
      readPhotos: async (_c, items) => {
        seen.push(items.map((i) => i.n))
        inFlight++
        mostAtOnce.push(inFlight)
        // Finish in reverse order: the pages must still come back in photo order.
        await new Promise((r) => setTimeout(r, 10 - items[0].n))
        inFlight--
        return items.map((i) => page(i.n))
      },
    }
    const steps: number[] = []
    const pages = await readAllPhotos(reader, 'X', photos(7), (i) => steps.push(i), new AbortController().signal, toDataUrl)
    expect(seen).toEqual([[1], [2], [3], [4], [5], [6], [7]])
    expect(Math.max(...mostAtOnce)).toBe(3)
    expect(steps).toEqual([0, 1, 2])
    expect(pages.map((p) => p.photo)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('stops at the first error, and stops the other photos in that group', async () => {
    const stopped: number[] = []
    const reader: Reader = {
      readPhotos: vi.fn((_c: string, items: { n: number }[], signal?: AbortSignal) => {
        if (items[0].n === 2) return Promise.reject(new AiError('ai_busy'))
        return new Promise<never>((_r, reject) => signal?.addEventListener('abort', () => {
          stopped.push(items[0].n)
          reject(new DOMException('x', 'AbortError'))
        }))
      }),
    }
    await expect(readAllPhotos(reader, 'X', photos(5), () => {}, new AbortController().signal, toDataUrl)).rejects.toMatchObject({ code: 'ai_busy' })
    expect(reader.readPhotos).toHaveBeenCalledTimes(3)
    expect(stopped.sort()).toEqual([1, 3])
  })

  it('Cancel stops it', async () => {
    const ctrl = new AbortController()
    const reader: Reader = {
      readPhotos: (_c, _i, signal) => new Promise((_r, reject) => signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))),
    }
    const run = readAllPhotos(reader, 'X', photos(2), () => ctrl.abort(), ctrl.signal, toDataUrl)
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('gives up on a photo that takes too long', async () => {
    vi.useFakeTimers()
    const reader: Reader = {
      readPhotos: (_c, _i, signal) => new Promise((_r, reject) => signal?.addEventListener('abort', () => reject(new DOMException('x', 'AbortError')))),
    }
    const run = readAllPhotos(reader, 'X', photos(1), () => {}, new AbortController().signal, toDataUrl).catch((e) => e)
    await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT_MS + 10)
    expect(await run).toMatchObject({ code: 'ai_slow' })
  })
})

describe('keeping what was read', () => {
  it('survives a reload and is cleared on request', () => {
    saveRead([page(2)])
    expect(loadRead()).toEqual([page(2)])
    saveRead(null)
    expect(loadRead()).toBeNull()
  })
})
