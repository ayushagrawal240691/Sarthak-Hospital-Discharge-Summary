/** A photo of one page, already shrunk. Kept in memory only, never saved. */
export interface Photo {
  id: string
  /** Temporary browser address for showing it (URL.createObjectURL). */
  url: string
  blob: Blob
  width: number
  height: number
}

/** Most photos for one patient. Keeps the AI request size and the free allowance in check. */
export const MAX_PHOTOS = 20
