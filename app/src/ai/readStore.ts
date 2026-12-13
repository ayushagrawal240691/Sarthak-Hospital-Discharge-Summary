import type { Page } from './readApi'

// What the AI read is kept in this browser tab only (sessionStorage), so a reload doesn't spend
// another AI use. Cleared on New patient, or when the tab is closed.
const KEY = 'sarthak-discharge:read'

export function saveRead(pages: Page[] | null, storage: Storage = sessionStorage): void {
  try {
    if (pages) storage.setItem(KEY, JSON.stringify(pages))
    else storage.removeItem(KEY)
  } catch {
    // Storage full or blocked: it just won't survive a reload.
  }
}

export function loadRead(storage: Storage = sessionStorage): Page[] | null {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? 'null')
    return Array.isArray(parsed) ? parsed as Page[] : null
  } catch {
    return null
  }
}
