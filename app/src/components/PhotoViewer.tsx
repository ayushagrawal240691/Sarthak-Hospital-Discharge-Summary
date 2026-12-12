import type { Photo } from '../photo/types'

interface Props {
  photo: Photo
  index: number
  total: number
  onRetake: () => void
  onDelete: () => void
  onClose: () => void
}

/** One photo shown large, to check it's clear, with Retake and Delete. */
export function PhotoViewer({ photo, index, total, onRetake, onDelete, onClose }: Props) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="viewer" role="dialog" aria-modal="true" aria-label={`Photo ${index + 1}`} onClick={(e) => e.stopPropagation()}>
        <img src={photo.url} alt={`Photo ${index + 1} of ${total}`} />
        <div className="bar">
          <span className="label">Photo {index + 1} of {total}</span>
          <button className="btn small danger" onClick={onDelete}>Delete</button>
          <button className="btn small" onClick={onRetake}>Retake</button>
          <button className="btn small primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
