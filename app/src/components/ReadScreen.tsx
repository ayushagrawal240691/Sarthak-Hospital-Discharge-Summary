import type { Page } from '../ai/readApi'
import type { Photo } from '../photo/types'

const KIND: Record<string, string> = {
  prescription: 'Prescription',
  case_sheet: 'Case sheet',
  lab_report: 'Lab report',
  imaging_report: 'Scan / X-ray report',
  procedure_note: 'Operation / procedure note',
  discharge_note: 'Discharge note',
  nursing_chart: 'Nursing chart',
  other: 'Other paper',
  unreadable: "Couldn't be read",
}

const TYPE: Record<string, string> = {
  patient: 'Patient',
  diagnosis: 'Diagnosis',
  complaint: 'Complaint',
  history: 'History',
  examination: 'Examination',
  investigation: 'Test',
  procedure: 'Procedure',
  hospital_medicine: 'Given in hospital',
  discharge_medicine: 'To take home',
  vital: 'Vitals',
  advice: 'Advice',
  note: 'Note',
}

interface Props {
  pages: Page[]
  /** The photos, if still on the phone (they're gone after a reload). */
  photos: Photo[]
  /** Why the summary couldn't be written from this (shown at the top). */
  error?: string
  /** Try writing the summary again from what was read (no new photo reading). */
  onWrite?: () => void
  onFillByHand: () => void
  onBack: () => void
}

/**
 * What the AI read from each photo. Shown when the summary couldn't be written from it, so the
 * reading isn't lost: staff can try writing again, or fill the form by hand.
 */
export function ReadScreen({ pages, photos, error, onWrite, onFillByHand, onBack }: Props) {
  const unsure = pages.reduce((n, p) => n + p.findings.filter((f) => f.unsure).length, 0)
  return (
    <>
      <main className="screen">
        <h1 className="title">What the AI read</h1>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="banner info" role="status">
          The photos have been read{onWrite ? '; only writing the summary is left' : ''}.
          {unsure > 0 && <> Yellow = the AI isn't sure ({unsure}).</>}
        </div>

        {pages.map((page) => {
          const photo = photos[page.photo - 1]
          return (
            <section key={page.photo} className={`card${page.kind === 'unreadable' ? ' missing' : ''}`} aria-labelledby={`read-${page.photo}`}>
              <div className="card-head readhead">
                {photo && <img className="readthumb" src={photo.url} alt="" />}
                <div>
                  <h2 id={`read-${page.photo}`}>Photo {page.photo}: {KIND[page.kind] ?? 'Other paper'}</h2>
                  <div className="hint">{[page.title, page.date].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
              {page.findings.length === 0 ? (
                <p className="empty">{page.kind === 'unreadable' ? 'Nothing could be read. Retake this photo flat, in good light.' : 'Nothing found on this page.'}</p>
              ) : (
                <ul className="findings">
                  {page.findings.map((f, i) => (
                    <li key={i}>
                      <span className="ftype">{TYPE[f.type] ?? 'Note'}</span>
                      <span>{f.label && <b>{f.label}{f.text ? ': ' : ''}</b>}{f.text}</span>
                      {f.unsure && <div className="flag"><b>Check this:</b> {f.unsure}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </main>
      <div className="bottombar">
        <button className="btn" onClick={onBack}>Back to photos</button>
        {onWrite && <button className="btn primary" onClick={onWrite}>Try writing again</button>}
        <button className={onWrite ? 'btn' : 'btn primary'} onClick={onFillByHand}>Fill the form by hand</button>
      </div>
    </>
  )
}
