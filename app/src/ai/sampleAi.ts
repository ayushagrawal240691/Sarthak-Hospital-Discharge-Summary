import { sampleSummaryRaw, template } from '../summary/config'
import { normalizeSummary } from '../summary/summary'
import type { Summary } from '../summary/types'
import { planSteps } from './steps'

// SAMPLE MODE: stands in for the real AI until it is connected (roadmap steps 5–6).
// It walks through the same steps the real AI will, then returns the made-up sample patient.
// The photos are not looked at or sent anywhere.

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Cancelled', 'AbortError'))
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export async function runSampleAi(
  photoCount: number,
  onStep: (index: number) => void,
  signal?: AbortSignal,
  stepMs = 1100,
): Promise<Summary> {
  const steps = planSteps(photoCount)
  for (let i = 0; i < steps.length; i++) {
    onStep(i)
    await sleep(stepMs, signal)
  }
  return normalizeSummary(template, sampleSummaryRaw)
}
