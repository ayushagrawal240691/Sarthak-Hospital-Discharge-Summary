import { useCallback, useEffect, useRef, useState } from 'react'
import { template } from '../summary/config'
import { isSummaryEmpty, summaryMeta } from '../summary/summary'
import type { Draft } from '../summary/types'
import { CloudError, type Api } from './api'

export type SaveState = 'off' | 'idle' | 'saving' | 'saved' | 'error'

interface Options {
  api: Api | null
  code: string | null
  draft: Draft | null
  /** Called after the first save, with the History id for that draft. */
  onSaved: (localKey: string, id: string) => void
  /** The code stopped working (turned off): sign out. */
  onCodeRejected: () => void
  delayMs?: number
}

/**
 * Saves the draft to History a moment after each change. Saves run one at a time, so a new
 * summary is never inserted twice, and unchanged drafts are not saved again.
 */
export function useAutoSave({ api, code, draft, onSaved, onCodeRejected, delayMs = 1200 }: Options) {
  const enabled = !!api && !!code
  const [state, setState] = useState<SaveState>('idle')
  const latest = useRef(draft)
  const chain = useRef<Promise<void>>(Promise.resolve())
  const lastSaved = useRef('')
  const ids = useRef(new Map<string, string>()) // localKey → History id
  const callbacks = useRef({ onSaved, onCodeRejected })

  useEffect(() => {
    latest.current = draft
    callbacks.current = { onSaved, onCodeRejected }
  })

  /** Save now. Pass the draft when leaving it, so the very latest change isn't lost. */
  const saveNow = useCallback((snapshot?: Draft | null): Promise<void> => {
    chain.current = chain.current.then(async () => {
      const d = snapshot ?? latest.current
      if (!api || !code || !d) return
      if (d.source === 'manual' && !d.id && isSummaryEmpty(template, d.summary)) return // nothing typed yet
      const key = JSON.stringify([d.localKey, d.summary, d.status])
      if (key === lastSaved.current) return
      const id = d.id ?? ids.current.get(d.localKey)
      setState('saving')
      try {
        const res = await api.saveSummary(code, {
          id,
          summary: d.summary,
          meta: summaryMeta(template, d.summary),
          status: d.status,
          source: d.source,
        })
        ids.current.set(d.localKey, res.id)
        lastSaved.current = key
        setState('saved')
        if (!d.id) callbacks.current.onSaved(d.localKey, res.id)
      } catch (e) {
        setState('error')
        if (e instanceof CloudError && e.code === 'wrong_code') callbacks.current.onCodeRejected()
      }
    })
    return chain.current
  }, [api, code])

  /** A draft just opened from History is already saved: don't save it again until it changes. */
  const markSaved = useCallback((d: Draft) => {
    lastSaved.current = JSON.stringify([d.localKey, d.summary, d.status])
    setState('saved')
  }, [])

  // Save a moment after each change.
  useEffect(() => {
    if (!enabled || !draft) return
    const timer = setTimeout(() => void saveNow(), delayMs)
    return () => clearTimeout(timer)
  }, [enabled, draft, delayMs, saveNow])

  return { state: enabled ? state : ('off' as SaveState), saveNow, markSaved }
}
