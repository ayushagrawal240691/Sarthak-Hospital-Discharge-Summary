import { describe, expect, it } from 'vitest'
import { runSampleAi } from './sampleAi'
import { planSteps } from './steps'

describe('waiting-screen steps', () => {
  it('reads photos in batches of 3, then writes', () => {
    expect(planSteps(7)).toEqual(['Reading photos 1–3', 'Reading photos 4–6', 'Reading photo 7', 'Writing the summary'])
    expect(planSteps(3)).toEqual(['Reading photos 1–3', 'Writing the summary'])
    expect(planSteps(5, false)).toEqual(['Reading photos 1–3', 'Reading photos 4–5'])
    expect(planSteps(1)).toEqual(['Reading photo 1', 'Writing the summary'])
  })
})

describe('sample mode', () => {
  it('walks through every step and returns the made-up patient', async () => {
    const seen: number[] = []
    const summary = await runSampleAi(5, (i) => seen.push(i), undefined, 1)
    expect(seen).toEqual([0, 1, 2])
    expect(summary.patient.fields?.name.text).toContain('sample')
  })

  it('stops when Cancel is pressed', async () => {
    const controller = new AbortController()
    const run = runSampleAi(8, () => controller.abort(), controller.signal, 50)
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  })
})
