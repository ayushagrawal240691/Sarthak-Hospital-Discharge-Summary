// Calls the "read-documents" server function (supabase/functions/read-documents), which checks
// the staff code and daily limit and asks the vision AI to read the photos. callFunction is
// shared with writeApi.ts (writing the summary).

/** Same shapes as supabase/functions/read-documents/read.ts. */
export interface Finding {
  type: string
  label: string
  text: string
  /** Why the AI isn't sure; '' when sure. */
  unsure: string
}

export interface Page {
  /** The photo's number on the phone (1, 2, 3…). */
  photo: number
  kind: string
  date: string
  title: string
  findings: Finding[]
}

export interface PhotoToRead {
  n: number
  /** data:image/jpeg;base64,… */
  image: string
}

export type AiErrorCode =
  | 'wrong_code'
  | 'too_many_attempts'
  | 'daily_limit'
  | 'bad_input'
  | 'ai_not_set_up'
  | 'ai_bad_key'
  | 'ai_busy'
  | 'ai_quota'
  | 'ai_slow'
  | 'ai_failed'
  | 'offline'

const BY_HAND = 'or fill the form by hand.'
const MESSAGES: Record<AiErrorCode, string> = {
  wrong_code: "Your staff code doesn't work any more.",
  too_many_attempts: 'Too many wrong codes from this phone. Please wait 15 minutes and try again.',
  daily_limit: `Today's AI limit for the hospital is used up (it resets at midnight). Please fill the form by hand.`,
  bad_input: `A photo couldn't be sent. Please retake it and try again, ${BY_HAND}`,
  ai_not_set_up: 'The AI isn\'t connected yet. Please fill the form by hand for now.',
  ai_bad_key: "The AI service isn't accepting the app's key. Please tell whoever looks after the app, and fill the form by hand for now.",
  ai_busy: `The AI service is busy. Wait a minute and try again, ${BY_HAND}`,
  ai_quota: `Today's free AI allowance is used up. It comes back at 5:30 am. Please fill the form by hand.`,
  ai_slow: `The AI took too long. Please try again, ${BY_HAND}`,
  ai_failed: `The AI couldn't read the photos this time. Please try again, ${BY_HAND}`,
  offline: 'No internet connection. Please check and try again.',
}

export class AiError extends Error {
  readonly code: AiErrorCode
  constructor(code: AiErrorCode) {
    super(MESSAGES[code])
    this.code = code
  }
}

const KNOWN = new Set<string>(Object.keys(MESSAGES))

/**
 * Sends `body` to a server function and returns its answer, or throws an AiError with a friendly
 * message. A Cancel (AbortError) is passed through unchanged.
 */
export async function callFunction(
  supabaseUrl: string,
  publicKey: string,
  fetchImpl: typeof fetch,
  name: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  let res: Response
  try {
    res = await fetchImpl(`${supabaseUrl}/functions/v1/${name}`, {
      method: 'POST',
      headers: { apikey: publicKey, Authorization: `Bearer ${publicKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (e) {
    const errName = (e as Error)?.name
    if (errName === 'AbortError') throw e // cancelled by the nurse
    if (errName === 'TimeoutError') throw new AiError('ai_slow')
    throw new AiError('offline')
  }
  if (res.status === 404) throw new AiError('ai_not_set_up') // function not deployed yet
  const data = await res.json().catch(() => null) as Record<string, unknown> | null
  if (typeof data?.error === 'string') throw new AiError(KNOWN.has(data.error) ? data.error as AiErrorCode : 'ai_failed')
  if (!res.ok || !data) throw new AiError('ai_failed')
  return data
}

export interface Reader {
  readPhotos(code: string, photos: PhotoToRead[], signal?: AbortSignal): Promise<Page[]>
}

export function makeReader(supabaseUrl: string, publicKey: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): Reader {
  return {
    async readPhotos(code, photos, signal) {
      const data = await callFunction(supabaseUrl, publicKey, fetchImpl, 'read-documents', { code, photos }, signal)
      if (!Array.isArray(data.pages)) throw new AiError('ai_failed')
      return data.pages as Page[]
    },
  }
}

export const url = import.meta.env.VITE_SUPABASE_URL
export const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const reader: Reader | null = url && key ? makeReader(url, key) : null
