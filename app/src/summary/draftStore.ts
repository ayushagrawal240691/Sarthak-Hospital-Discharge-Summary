import { normalizeSummary } from './summary'
import type { Draft, DraftSource, Summary, Template } from './types'

// The draft being worked on is kept in this browser tab only (sessionStorage), so a reload
// doesn't lose it or spend another AI use. Closing the tab clears it.
const KEY = 'sarthak-discharge:draft'
const SOURCES = ['sample', 'manual', 'ai'] as const

let counter = 0
const newKey = () => `d${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Start a new draft (or open one from History, when `id` and `status` are given). */
export function makeDraft(summary: Summary, source: DraftSource, saved?: { id: string; status: 'draft' | 'printed' }): Draft {
  return { summary, source, localKey: newKey(), status: saved?.status ?? 'draft', ...(saved ? { id: saved.id } : {}) }
}

export function saveDraft(draft: Draft | null, storage: Storage = sessionStorage): void {
  try {
    if (draft) storage.setItem(KEY, JSON.stringify(draft))
    else storage.removeItem(KEY)
  } catch {
    // Storage full or blocked (private mode): the app still works, it just won't survive a reload.
  }
}

export function loadDraft(t: Template, storage: Storage = sessionStorage): Draft | null {
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const p = parsed as Partial<Record<keyof Draft, unknown>>
    if (!SOURCES.includes(p.source as DraftSource)) return null
    const draft = makeDraft(normalizeSummary(t, p.summary), p.source as DraftSource)
    if (typeof p.localKey === 'string' && p.localKey) draft.localKey = p.localKey
    if (typeof p.id === 'string' && p.id) draft.id = p.id
    if (p.status === 'printed') draft.status = 'printed'
    return draft
  } catch {
    return null
  }
}
