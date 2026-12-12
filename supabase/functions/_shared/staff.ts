// Checks the staff code and counts one AI use against today's limit, in one database call
// (claim_ai_use in supabase/schema.sql). Called with the app's public key, like the app itself:
// the database function does the checking, so no admin key is needed here.
import type { ErrorCode } from './http.ts'

export interface ClaimInput {
  supabaseUrl: string
  apiKey: string
  code: string
  kind: 'photos' | 'summary'
  amount: number
  dailyLimit: number
  clientIp: string
}

export type ClaimResult = { ok: true } | { ok: false; error: ErrorCode }

export async function claimAiUse(input: ClaimInput, fetchImpl: typeof fetch = fetch): Promise<ClaimResult> {
  let res: Response
  try {
    res = await fetchImpl(`${input.supabaseUrl}/rest/v1/rpc/claim_ai_use`, {
      method: 'POST',
      headers: {
        apikey: input.apiKey,
        Authorization: `Bearer ${input.apiKey}`,
        'Content-Type': 'application/json',
        ...(input.clientIp ? { 'x-forwarded-for': input.clientIp } : {}),
      },
      body: JSON.stringify({
        p_code: input.code,
        p_kind: input.kind,
        p_amount: input.amount,
        p_daily_limit: input.dailyLimit,
      }),
    })
  } catch {
    return { ok: false, error: 'ai_failed' }
  }
  if (!res.ok) {
    console.error(JSON.stringify({ where: 'claim_ai_use', status: res.status }))
    return { ok: false, error: 'ai_failed' }
  }
  const data = await res.json().catch(() => null) as { error?: string; result?: string } | null
  if (data?.error === 'wrong_code' || data?.error === 'too_many_attempts' || data?.error === 'bad_input') {
    return { ok: false, error: data.error }
  }
  if (data?.result === 'limit') return { ok: false, error: 'daily_limit' }
  if (data?.result === 'ok') return { ok: true }
  return { ok: false, error: 'ai_failed' }
}
