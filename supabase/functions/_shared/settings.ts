// Where the AI lives and which model to use, from the Supabase secrets (see docs/AI_SETUP.md).
import type { AiSettings } from './ai.ts'

export interface Env {
  get(name: string): string | undefined
}

/** Cloudflare Workers AI, with an open model that reads photos and writes text. */
export const DEFAULT_MODEL = '@cf/qwen/qwen3.8-27b'

/**
 * AI_BASE_URL if set, otherwise Cloudflare's OpenAI-style address for the account in
 * CLOUDFLARE_ACCOUNT_ID (a 32-character code). Empty when neither is usable.
 */
export function aiBaseUrl(env: Env): string {
  const own = env.get('AI_BASE_URL')?.trim()
  if (own) return own
  const account = env.get('CLOUDFLARE_ACCOUNT_ID')?.trim() ?? ''
  if (!/^[0-9a-f]{32}$/i.test(account)) return ''
  return `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1`
}

/** The AI settings, using the model in `modelSecret` if that secret is set. */
export function aiSettings(env: Env, modelSecret: string): AiSettings {
  return {
    baseUrl: aiBaseUrl(env),
    apiKey: env.get('AI_API_KEY') ?? '',
    model: env.get(modelSecret)?.trim() || DEFAULT_MODEL,
  }
}

/** A whole number from a secret, or the default when it's missing or not a positive number. */
export function numberSetting(env: Env, name: string, fallback: number): number {
  const n = Number(env.get(name))
  return Number.isInteger(n) && n > 0 ? n : fallback
}
