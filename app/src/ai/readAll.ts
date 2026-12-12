import type { Photo } from '../photo/types'
import { AiError, type Page, type Reader } from './readApi'
import { PHOTOS_PER_BATCH } from './steps'

/** The app gives up on one batch after this long (the server gives up a little sooner). */
export const BATCH_TIMEOUT_MS = 90_000

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/**
 * Reads all photos, a few at a time, one batch after another (free AI services limit photos
 * per request and requests per minute). Calls onStep(i) as batch i starts.
 * Cancel with `signal`; each batch also gives up after BATCH_TIMEOUT_MS.
 */
export async function readAllPhotos(
  reader: Reader,
  code: string,
  photos: Photo[],
  onStep: (index: number) => void,
  signal: AbortSignal,
  toDataUrl: (b: Blob) => Promise<string> = blobToDataUrl,
): Promise<Page[]> {
  const pages: Page[] = []
  for (let start = 0, step = 0; start < photos.length; start += PHOTOS_PER_BATCH, step++) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
    onStep(step)
    const batch = photos.slice(start, start + PHOTOS_PER_BATCH)
    const items = await Promise.all(batch.map(async (p, i) => ({ n: start + i + 1, image: await toDataUrl(p.blob) })))
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')

    const timeout = new AbortController()
    const timer = setTimeout(() => timeout.abort(), BATCH_TIMEOUT_MS)
    const both = new AbortController()
    const stopBoth = () => both.abort()
    signal.addEventListener('abort', stopBoth, { once: true })
    timeout.signal.addEventListener('abort', stopBoth, { once: true })
    try {
      pages.push(...await reader.readPhotos(code, items, both.signal))
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') {
        if (signal.aborted) throw e
        throw new AiError('ai_slow')
      }
      throw e
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', stopBoth)
    }
  }
  return pages
}
