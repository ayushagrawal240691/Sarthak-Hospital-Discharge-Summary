/** Photos are read in groups of 3 (one request per photo, sent together), shown as one step each. */
export const PHOTOS_PER_BATCH = 3

export const WRITING_STEP = 'Writing the summary'

/** The steps shown on the waiting screen, e.g. "Reading photos 1–3", …, "Writing the summary". */
export function planSteps(photoCount: number, withWriting = true): string[] {
  const steps: string[] = []
  for (let start = 1; start <= photoCount; start += PHOTOS_PER_BATCH) {
    const end = Math.min(start + PHOTOS_PER_BATCH - 1, photoCount)
    steps.push(start === end ? `Reading photo ${start}` : `Reading photos ${start}–${end}`)
  }
  if (withWriting) steps.push(WRITING_STEP)
  return steps
}
