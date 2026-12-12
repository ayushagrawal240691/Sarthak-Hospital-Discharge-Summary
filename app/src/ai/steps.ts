/** Photos are read in small batches; free AI services limit photos per request. */
export const PHOTOS_PER_BATCH = 4

/** The steps shown on the waiting screen, e.g. "Reading photos 1–4", …, "Writing the summary". */
export function planSteps(photoCount: number): string[] {
  const steps: string[] = []
  for (let start = 1; start <= photoCount; start += PHOTOS_PER_BATCH) {
    const end = Math.min(start + PHOTOS_PER_BATCH - 1, photoCount)
    steps.push(start === end ? `Reading photo ${start}` : `Reading photos ${start}–${end}`)
  }
  steps.push('Writing the summary')
  return steps
}
