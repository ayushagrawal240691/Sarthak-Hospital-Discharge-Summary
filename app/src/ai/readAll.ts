import type { Photo } from '../photo/types'
import { AiError, type Page, type PhotoToRead, type Reader } from './readApi'
import { PHOTOS_PER_BATCH } from './steps'

/** The app gives up on one photo after this long (the server gives up a little sooner). */
export const BATCH_TIMEOUT_MS = 125_000

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/**
 * Reads all photos in groups of PHOTOS_PER_BATCH, one group after another. Inside a group each
 * photo is its own request, all sent at once: one page per request keeps the AI's answer short,
 * so each request finishes well within the time limit. Calls onStep(i) as group i starts.
 * Cancel with `signal`; each request also gives up after BATCH_TIMEOUT_MS. If one request fails,
 * the others in its group are stopped.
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

    const group = new AbortController() // stops the whole group: cancel, or one request failed
    const stopGroup = () => group.abort()
    signal.addEventListener('abort', stopGroup, { once: true })
    try {
      const results = await Promise.all(items.map((item) => readOne(reader, code, item, group)))
      for (const r of results) pages.push(...r)
    } catch (e) {
      group.abort()
      throw e
    } finally {
      signal.removeEventListener('abort', stopGroup)
    }
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  }
  return pages
}

async function readOne(reader: Reader, code: string, item: PhotoToRead, group: AbortController): Promise<Page[]> {
  const mine = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; mine.abort() }, BATCH_TIMEOUT_MS)
  const stop = () => mine.abort()
  if (group.signal.aborted) mine.abort()
  else group.signal.addEventListener('abort', stop, { once: true })
  try {
    return await reader.readPhotos(code, [item], mine.signal)
  } catch (e) {
    if ((e as Error)?.name === 'AbortError' && timedOut) throw new AiError('ai_slow')
    throw e
  } finally {
    clearTimeout(timer)
    group.signal.removeEventListener('abort', stop)
  }
}
