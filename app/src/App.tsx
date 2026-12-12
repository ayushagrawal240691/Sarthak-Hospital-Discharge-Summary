import { useEffect, useRef, useState } from 'react'
import { runSampleAi } from './ai/sampleAi'
import { planSteps } from './ai/steps'
import { AppBar } from './components/AppBar'
import { CaptureScreen } from './components/CaptureScreen'
import { DraftScreen } from './components/DraftScreen'
import { PrintSummary } from './components/PrintSummary'
import { WorkingScreen } from './components/WorkingScreen'
import { shrinkPhoto } from './photo/shrink'
import { MAX_PHOTOS, type Photo } from './photo/types'
import { template } from './summary/config'
import { loadDraft, saveDraft } from './summary/draftStore'
import { emptySummary } from './summary/summary'
import type { Draft } from './summary/types'

type Screen = 'capture' | 'working' | 'draft'

let nextId = 0
const newId = () => `p${Date.now()}-${nextId++}`

export default function App() {
  const [draft, setDraft] = useState<Draft | null>(() => loadDraft(template))
  const [screen, setScreen] = useState<Screen>(() => (draft ? 'draft' : 'capture'))
  const [photos, setPhotos] = useState<Photo[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  // Keep the draft in this tab's storage, so a reload doesn't lose it.
  useEffect(() => {
    saveDraft(draft)
  }, [draft])

  // Each screen starts at the top. (Block body on purpose: newer browsers return a Promise from
  // scrollTo, and an effect may only return a clean-up function.)
  useEffect(() => {
    window.scrollTo?.(0, 0)
  }, [screen])

  const shrinkAll = async (files: File[]): Promise<Photo[]> => {
    const out: Photo[] = []
    for (const file of files) {
      const s = await shrinkPhoto(file)
      out.push({ id: newId(), url: URL.createObjectURL(s.blob), ...s })
    }
    return out
  }

  const addPhotos = async (files: File[]) => {
    if (!files.length) return
    setError('')
    const room = MAX_PHOTOS - photos.length
    if (files.length > room) setError(`Only ${room} more ${room === 1 ? 'photo fits' : 'photos fit'} (most is ${MAX_PHOTOS}). The rest were left out.`)
    setBusy(true)
    try {
      const added = await shrinkAll(files.slice(0, room))
      setPhotos((prev) => [...prev, ...added])
    } catch {
      setError("That photo couldn't be opened. Please take it again.")
    } finally {
      setBusy(false)
    }
  }

  const replacePhoto = async (id: string, file: File) => {
    setError('')
    setBusy(true)
    try {
      const [fresh] = await shrinkAll([file])
      setPhotos((prev) => prev.map((p) => {
        if (p.id !== id) return p
        URL.revokeObjectURL(p.url)
        return { ...fresh, id }
      }))
    } catch {
      setError("That photo couldn't be opened. Please take it again.")
    } finally {
      setBusy(false)
    }
  }

  const deletePhoto = (id: string) => {
    const gone = photos.find((p) => p.id === id)
    if (gone) URL.revokeObjectURL(gone.url)
    setPhotos((prev) => prev.filter((p) => p.id !== id))
  }

  const goAhead = async () => {
    const controller = new AbortController()
    abortRef.current = controller
    setStep(0)
    setScreen('working')
    try {
      // SAMPLE MODE until the AI is connected (roadmap steps 5–6).
      const summary = await runSampleAi(photos.length, setStep, controller.signal)
      setDraft({ summary, source: 'sample' })
      setScreen('draft')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Something went wrong. Please try again, or fill the form by hand.')
      setScreen('capture')
    } finally {
      abortRef.current = null
    }
  }

  const fillByHand = () => {
    setDraft({ summary: emptySummary(template), source: 'manual' })
    setScreen('draft')
  }

  const newPatient = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.url))
    setPhotos([])
    setDraft(null)
    setError('')
    setScreen('capture')
  }

  return (
    <div className="app">
      <AppBar subtitle={screen === 'draft' ? 'Draft · check\nbefore signing' : 'Discharge\nSummary'} />

      {screen === 'capture' && (
        <CaptureScreen
          photos={photos}
          busy={busy}
          error={error}
          onAdd={addPhotos}
          onReplace={replacePhoto}
          onDelete={deletePhoto}
          onGo={goAhead}
          onManual={fillByHand}
        />
      )}

      {screen === 'working' && (
        <WorkingScreen steps={planSteps(photos.length)} current={step} onCancel={() => abortRef.current?.abort()} />
      )}

      {screen === 'draft' && draft && (
        <>
          <DraftScreen template={template} draft={draft} onChange={setDraft} onPrint={() => window.print()} onNewPatient={newPatient} />
          <PrintSummary template={template} summary={draft.summary} source={draft.source} />
        </>
      )}
    </div>
  )
}
