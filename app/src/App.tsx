import { useCallback, useEffect, useRef, useState } from 'react'
import { runSampleAi } from './ai/sampleAi'
import { planSteps } from './ai/steps'
import { api as defaultApi, type Api, type SavedSummary, type StaffInfo } from './cloud/api'
import { loadStaff, saveStaff, type StaffSession } from './cloud/staffStore'
import { useAutoSave } from './cloud/useAutoSave'
import { AppBar } from './components/AppBar'
import { CaptureScreen } from './components/CaptureScreen'
import { CodeScreen } from './components/CodeScreen'
import { DraftScreen } from './components/DraftScreen'
import { HistoryScreen } from './components/HistoryScreen'
import { PrintSummary } from './components/PrintSummary'
import { StaffBar } from './components/StaffBar'
import { WorkingScreen } from './components/WorkingScreen'
import { shrinkPhoto } from './photo/shrink'
import { MAX_PHOTOS, type Photo } from './photo/types'
import { template } from './summary/config'
import { loadDraft, makeDraft, saveDraft } from './summary/draftStore'
import { emptySummary, normalizeSummary } from './summary/summary'
import type { Draft } from './summary/types'

type Screen = 'capture' | 'working' | 'draft' | 'history'

let nextId = 0
const newId = () => `p${Date.now()}-${nextId++}`

interface Props {
  /** The database connection; null runs the app without codes or History. Tests pass a fake. */
  cloud?: Api | null
}

export default function App({ cloud = defaultApi }: Props) {
  const [staff, setStaff] = useState<StaffSession | null>(() => (cloud ? loadStaff() : null))
  const [codeNotice, setCodeNotice] = useState('')
  const [draft, setDraft] = useState<Draft | null>(() => loadDraft(template))
  const [screen, setScreen] = useState<Screen>(() => (draft ? 'draft' : 'capture'))
  const [photos, setPhotos] = useState<Photo[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  const signOut = useCallback((notice = '') => {
    saveStaff(null)
    setStaff(null)
    setCodeNotice(notice)
  }, [])

  const autosave = useAutoSave({
    api: cloud,
    code: staff?.code ?? null,
    draft,
    onSaved: (localKey, id) => setDraft((prev) => (prev && prev.localKey === localKey && !prev.id ? { ...prev, id } : prev)),
    onCodeRejected: () => signOut('Your staff code no longer works. Please enter your code again, or ask the doctor in charge.'),
  })

  // Keep the draft in this tab's storage, so a reload doesn't lose it.
  useEffect(() => {
    saveDraft(draft)
  }, [draft])

  // Each screen starts at the top. (Block body on purpose: newer browsers return a Promise from
  // scrollTo, and an effect may only return a clean-up function.)
  useEffect(() => {
    window.scrollTo?.(0, 0)
  }, [screen])

  const signIn = (code: string, info: StaffInfo) => {
    const session = { code, ...info }
    saveStaff(session)
    setStaff(session)
    setCodeNotice('')
  }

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
      setDraft(makeDraft(summary, 'sample'))
      setScreen('draft')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Something went wrong. Please try again, or fill the form by hand.')
      setScreen('capture')
    } finally {
      abortRef.current = null
    }
  }

  const fillByHand = () => {
    setDraft(makeDraft(emptySummary(template), 'manual'))
    setScreen('draft')
  }

  const openFromHistory = (saved: SavedSummary) => {
    const d = makeDraft(normalizeSummary(template, saved.summary), saved.source, { id: saved.id, status: saved.status })
    autosave.markSaved(d)
    setDraft(d)
    setScreen('draft')
  }

  const print = () => {
    if (draft && draft.status !== 'printed') setDraft({ ...draft, status: 'printed' }) // saved to History as printed
    window.print()
  }

  const newPatient = () => {
    void autosave.saveNow(draft)
    photos.forEach((p) => URL.revokeObjectURL(p.url))
    setPhotos([])
    setDraft(null)
    setError('')
    setScreen('capture')
  }

  const historyOn = !!cloud && !!staff
  const appBarSubtitle = screen === 'draft' ? 'Draft · check\nbefore signing' : screen === 'history' ? 'History' : 'Discharge\nSummary'

  if (cloud && !staff) {
    return (
      <div className="app">
        <AppBar subtitle={'Discharge\nSummary'} />
        <CodeScreen api={cloud} notice={codeNotice} onSignedIn={signIn} />
      </div>
    )
  }

  return (
    <div className="app">
      <AppBar subtitle={appBarSubtitle} />

      {historyOn && staff && screen !== 'working' && (
        <StaffBar
          label={staff.label}
          hint={staff.hint}
          onHistory={screen !== 'history' ? () => {
            void autosave.saveNow(draft)
            setScreen('history')
          } : undefined}
          onBack={screen === 'history' ? () => setScreen(draft ? 'draft' : 'capture') : undefined}
          onSwitch={() => {
            void autosave.saveNow(draft)
            signOut()
          }}
        />
      )}

      {screen === 'capture' && (
        <>
          {!cloud && (
            <div className="notice no-print">History is off: the app isn't connected to the database yet.</div>
          )}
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
        </>
      )}

      {screen === 'working' && (
        <WorkingScreen steps={planSteps(photos.length)} current={step} onCancel={() => abortRef.current?.abort()} />
      )}

      {screen === 'history' && cloud && staff && (
        <HistoryScreen api={cloud} code={staff.code} isAdmin={staff.isAdmin} onOpen={openFromHistory} />
      )}

      {screen === 'draft' && draft && (
        <>
          <DraftScreen
            template={template}
            draft={draft}
            saveState={autosave.state}
            onRetrySave={() => void autosave.saveNow()}
            onChange={setDraft}
            onPrint={print}
            onNewPatient={newPatient}
          />
          <PrintSummary template={template} summary={draft.summary} source={draft.source} />
        </>
      )}
    </div>
  )
}
