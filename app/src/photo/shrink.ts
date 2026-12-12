// Photos are shrunk on the phone before sending: smaller is faster and uses less of the free
// AI allowance, and text stays readable at this size.
export const MAX_SIDE = 1280
export const JPEG_QUALITY = 0.8

/** Scale a width × height down (never up) so the longest side is at most `max`. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 }
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      // Respects the phone's rotation info, so portrait photos stay upright.
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height, done: () => bmp.close() }
    } catch {
      // Fall back to an <img> below (older phones, unusual formats).
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}

export interface ShrunkPhoto {
  blob: Blob
  width: number
  height: number
}

export async function shrinkPhoto(file: Blob): Promise<ShrunkPhoto> {
  const img = await decode(file)
  try {
    const size = fitWithin(img.width, img.height)
    if (!size.width) throw new Error('Empty image')
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No canvas')
    ctx.fillStyle = '#fff' // transparent PNGs become white, not black
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.drawImage(img.source, 0, 0, size.width, size.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', JPEG_QUALITY))
    if (!blob) throw new Error('Could not make JPEG')
    return { blob, ...size }
  } finally {
    img.done()
  }
}
