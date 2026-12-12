import { describe, expect, it } from 'vitest'
import { template } from './config'
import { loadDraft, saveDraft } from './draftStore'
import { emptySummary } from './summary'

describe('draft kept in the browser tab', () => {
  it('comes back the same after a reload', () => {
    const draft = { summary: emptySummary(template), source: 'manual' as const }
    draft.summary.course.items = [{ text: 'Recovered well.' }]
    saveDraft(draft)
    expect(loadDraft(template)).toEqual(draft)
  })

  it('is gone after clearing', () => {
    saveDraft({ summary: emptySummary(template), source: 'sample' })
    saveDraft(null)
    expect(loadDraft(template)).toBeNull()
  })

  it('ignores broken or strange saved data', () => {
    sessionStorage.setItem('sarthak-discharge:draft', '{not json')
    expect(loadDraft(template)).toBeNull()
    sessionStorage.setItem('sarthak-discharge:draft', JSON.stringify({ summary: {}, source: 'hacker' }))
    expect(loadDraft(template)).toBeNull()
  })

  it("doesn't crash when storage is blocked", () => {
    const blocked = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    } as unknown as Storage
    expect(() => saveDraft({ summary: emptySummary(template), source: 'ai' }, blocked)).not.toThrow()
    expect(loadDraft(template, blocked)).toBeNull()
  })
})
