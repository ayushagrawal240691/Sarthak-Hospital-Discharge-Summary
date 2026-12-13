// Calls the "write-summary" server function (supabase/functions/write-summary): it gets what the
// AI read from the photos (text only) and the template's sections, and returns the draft summary.
import type { SectionDef, Summary, Template } from '../summary/types'
import { normalizeSummary } from '../summary/summary'
import { AiError, callFunction, key, type Page, url } from './readApi'

export interface Writer {
  /** Returns the AI's draft as sent by the server (tidied again with normalizeSummary). */
  writeSummary(code: string, sections: SectionDef[], pages: Page[], signal?: AbortSignal): Promise<unknown>
}

export function makeWriter(supabaseUrl: string, publicKey: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): Writer {
  return {
    async writeSummary(code, sections, pages, signal) {
      const data = await callFunction(supabaseUrl, publicKey, fetchImpl, 'write-summary', { code, sections, pages }, signal)
      if (!data.summary || typeof data.summary !== 'object') throw new AiError('ai_failed')
      return data.summary
    },
  }
}

export const writer: Writer | null = url && key ? makeWriter(url, key) : null

/** The app gives up on writing after this long (the server gives up a little sooner). */
export const WRITE_TIMEOUT_MS = 125_000

/** True when the AI found anything at all to write a summary from. */
export function hasFindings(pages: Page[]): boolean {
  return pages.some((p) => p.findings.length > 0)
}

/**
 * Asks the AI to write the draft from what it read, and returns it in the template's shape.
 * Cancel with `signal`; gives up after WRITE_TIMEOUT_MS.
 */
export async function writeDraft(writer: Writer, code: string, t: Template, pages: Page[], signal: AbortSignal): Promise<Summary> {
  const mine = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; mine.abort() }, WRITE_TIMEOUT_MS)
  const stop = () => mine.abort()
  if (signal.aborted) mine.abort()
  else signal.addEventListener('abort', stop, { once: true })
  try {
    return normalizeSummary(t, await writer.writeSummary(code, t.sections, pages, mine.signal))
  } catch (e) {
    if ((e as Error)?.name === 'AbortError' && timedOut) throw new AiError('ai_slow')
    throw e
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}
