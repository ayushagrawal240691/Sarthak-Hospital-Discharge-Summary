import { describe, expect, it } from 'vitest'
import { template } from './config'
import { loadDraft, makeDraft, saveDraft } from './draftStore'
import { emptySummary } from './summary'

describe('draft kept in the browser tab', () => {
  it('comes back the same after a reload', () => {
    const draft = makeDraft(emptySummary(template), 'manual')
    draft.summary.course.items = [{ text: 'Recovered well.' }]
    saveDraft(draft)
    expect(loadDraft(template)).toEqual(draft)
  })

  it('remembers the History id and printed status', () => {
    const draft = makeDraft(emptySummary(template), 'ai', { id: 'abc-123', status: 'printed' })
    saveDraft(draft)
    expect(loadDraft(template)).toMatchObject({ id: 'abc-123', status: 'printed', localKey: draft.localKey })
  })

  it('gives every new draft its own key', () => {
    expect(makeDraft(emptySummary(template), 'ai').localKey).not.toBe(makeDraft(emptySummary(template), 'ai').localKey)
  })

  it('is gone after clearing', () => {
    saveDraft(makeDraft(emptySummary(template), 'sample'))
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
    expect(() => saveDraft(makeDraft(emptySummary(template), 'ai'), blocked)).not.toThrow()
    expect(loadDraft(template, blocked)).toBeNull()
  })
})
