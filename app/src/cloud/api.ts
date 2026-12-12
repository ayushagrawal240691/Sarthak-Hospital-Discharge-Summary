// Calls to the database functions in supabase/schema.sql. Each one sends the staff code;
// the database checks it before doing anything.
import type { Summary, SummaryMeta } from '../summary/types'
import { supabase } from './supabase'

export type CloudErrorCode =
  | 'wrong_code'
  | 'too_many_attempts'
  | 'not_admin'
  | 'not_found'
  | 'bad_input'
  | 'offline'
  | 'unknown'

const MESSAGES: Record<CloudErrorCode, string> = {
  wrong_code: "That code isn't right. Check it, or ask the doctor in charge.",
  too_many_attempts: 'Too many wrong codes from this phone. Please wait 15 minutes and try again.',
  not_admin: 'Only an admin code can do this.',
  not_found: 'That summary is no longer there (it may have been deleted).',
  bad_input: "Something in this summary couldn't be saved. Please try again.",
  offline: 'No internet connection. Please check and try again.',
  unknown: 'Something went wrong. Please try again.',
}

export class CloudError extends Error {
  readonly code: CloudErrorCode
  constructor(code: CloudErrorCode) {
    super(MESSAGES[code])
    this.code = code
  }
}

export interface StaffInfo {
  label: string
  hint: string
  isAdmin: boolean
}

export interface HistoryItem {
  id: string
  created_at: string
  updated_at: string
  status: 'draft' | 'printed'
  source: 'ai' | 'manual' | 'sample'
  patient_name: string
  uhid: string
  admitted_on: string
  discharged_on: string
  diagnosis: string
  created_by_label: string
  created_by_hint: string
  updated_by_label: string
}

export interface SavedSummary {
  id: string
  status: 'draft' | 'printed'
  source: 'ai' | 'manual' | 'sample'
  summary: unknown
}

/** The small part of the Supabase client we use (so tests can pass a fake). */
export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>
}

const KNOWN = new Set<string>(Object.keys(MESSAGES))

async function call<T>(client: RpcClient, fn: string, args: Record<string, unknown>): Promise<T> {
  let res: Awaited<ReturnType<RpcClient['rpc']>>
  try {
    res = await client.rpc(fn, args)
  } catch {
    throw new CloudError('offline')
  }
  if (res.error) {
    throw new CloudError(/fetch|network|load failed/i.test(res.error.message) ? 'offline' : 'unknown')
  }
  const data = res.data as Record<string, unknown> | null
  if (data && typeof data === 'object' && typeof data.error === 'string') {
    throw new CloudError(KNOWN.has(data.error) ? (data.error as CloudErrorCode) : 'unknown')
  }
  if (!data || typeof data !== 'object') throw new CloudError('unknown')
  return data as T
}

export function makeApi(client: RpcClient) {
  return {
    async checkCode(code: string): Promise<StaffInfo> {
      const d = await call<{ label: string; hint: string; is_admin: boolean }>(client, 'check_staff_code', { p_code: code })
      return { label: d.label, hint: d.hint, isAdmin: d.is_admin === true }
    },

    async saveSummary(
      code: string,
      s: { id?: string; summary: Summary; meta: SummaryMeta; status: 'draft' | 'printed'; source: 'ai' | 'manual' | 'sample' },
    ): Promise<{ id: string; status: 'draft' | 'printed' }> {
      return call(client, 'save_summary', {
        p_code: code, p_id: s.id ?? null, p_summary: s.summary, p_meta: s.meta, p_status: s.status, p_source: s.source,
      })
    },

    async listSummaries(code: string, search = '', limit = 30, offset = 0): Promise<HistoryItem[]> {
      const d = await call<{ items: HistoryItem[] }>(client, 'list_summaries', { p_code: code, p_search: search, p_limit: limit, p_offset: offset })
      return Array.isArray(d.items) ? d.items : []
    },

    async getSummary(code: string, id: string): Promise<SavedSummary> {
      return call(client, 'get_summary', { p_code: code, p_id: id })
    },

    async deleteSummary(code: string, id: string): Promise<void> {
      await call(client, 'delete_summary', { p_code: code, p_id: id })
    },
  }
}

export type Api = ReturnType<typeof makeApi>

/** null when the app isn't connected to Supabase (no settings): then it runs without codes or History. */
export const api: Api | null = supabase ? makeApi(supabase as unknown as RpcClient) : null
