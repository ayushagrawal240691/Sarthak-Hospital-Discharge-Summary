import { useRef, useState } from 'react'
import { MAX_PHOTOS, type Photo } from '../photo/types'
import { ConfirmDialog } from './ConfirmDialog'
import { PhotoViewer } from './PhotoViewer'

interface Props {
  photos: Photo[]
  busy: boolean
  error: string
  onAdd: (files: File[]) => void
  onReplace: (id: string, file: File) => void
  onDelete: (id: string) => void
  onGo: () => void
  onManual: () => void
}

const CameraIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
)

export function CaptureScreen({ photos, busy, error, onAdd, onReplace, onDelete, onGo, onManual }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const retakeRef = useRef<HTMLInputElement>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const full = photos.length >= MAX_PHOTOS
  const viewIndex = photos.findIndex((p) => p.id === viewing)

  const takeFiles = (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? [])
    input.value = '' // so choosing the same photo again still counts
    return files
  }

  return (
    <main className="screen">
      <div>
        <h1 className="title">New discharge</h1>
        <p className="hint">Photograph every prescription, report and case sheet from the stay. One page per photo, flat and in good light.</p>
      </div>

      <button className="big-camera" onClick={() => cameraRef.current?.click()} disabled={busy || full}>
        <CameraIcon /> Take photo
      </button>
      {/* capture="environment" opens the back camera directly on phones */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden data-testid="camera-input"
        onChange={(e) => onAdd(takeFiles(e.currentTarget))} />
      <input ref={galleryRef} type="file" accept="image/*" multiple hidden data-testid="gallery-input"
        onChange={(e) => onAdd(takeFiles(e.currentTarget))} />
      <input ref={retakeRef} type="file" accept="image/*" capture="environment" hidden data-testid="retake-input"
        onChange={(e) => {
          const [file] = takeFiles(e.currentTarget)
          if (file && viewing) onReplace(viewing, file)
        }} />

      {busy && <div className="busy" role="status">Preparing photo…</div>}
      {error && <div className="error" role="alert">{error}</div>}

      {photos.length === 0 ? (
        <div className="empty-photos">No photos yet. Tap <b>Take photo</b> to start.</div>
      ) : (
        <>
          <div className="count">{photos.length} {photos.length === 1 ? 'photo' : 'photos'} · tap one to check, retake or delete</div>
          <div className="grid">
            {photos.map((p, i) => (
              <button key={p.id} className="thumb" onClick={() => setViewing(p.id)} aria-label={`Photo ${i + 1}: check, retake or delete`}>
                <img src={p.url} alt="" />
                <span className="num">{i + 1}</span>
              </button>
            ))}
            {!full && (
              <button className="thumb add" onClick={() => cameraRef.current?.click()} aria-label="Take another photo" disabled={busy}>+</button>
            )}
          </div>
          {full && <div className="hint">That's the most ({MAX_PHOTOS}) for one patient.</div>}
        </>
      )}

      <button className="linkbtn" onClick={() => galleryRef.current?.click()} disabled={busy || full}>
        Choose photos from the gallery instead
      </button>

      <button className="btn go" onClick={() => setConfirming(true)} disabled={busy || photos.length === 0}>
        Go ahead →
      </button>
      <button className="linkbtn" onClick={onManual}>No AI right now? Fill the form by hand</button>

      {viewIndex >= 0 && (
        <PhotoViewer
          photo={photos[viewIndex]}
          index={viewIndex}
          total={photos.length}
          onRetake={() => retakeRef.current?.click()}
          onDelete={() => {
            onDelete(photos[viewIndex].id)
            setViewing(null)
          }}
          onClose={() => setViewing(null)}
        />
      )}

      {confirming && (
        <ConfirmDialog
          title={`Use these ${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}?`}
          message="Check that every page is clear and nothing is missing: prescriptions, reports, case sheet, drug chart."
          confirmLabel="Yes, go ahead"
          cancelLabel="Add more"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            onGo()
          }}
        />
      )}
    </main>
  )
}
