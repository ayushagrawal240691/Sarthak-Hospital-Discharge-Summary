import { normalizeSummary } from './summary'
import type { Draft, Template } from './types'

// The draft being worked on is kept in this browser tab only (sessionStorage), so a reload
// doesn't lose it or spend another AI use. Closing the tab clears it.
const KEY = 'sarthak-discharge:draft'
const SOURCES = ['sample', 'manual', 'ai'] as const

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
    const { summary, source } = parsed as { summary?: unknown; source?: unknown }
    if (!SOURCES.includes(source as Draft['source'])) return null
    return { summary: normalizeSummary(t, summary), source: source as Draft['source'] }
  } catch {
    return null
  }
}
