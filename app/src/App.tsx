import { useCallback, useEffect, useRef, useState } from 'react'
import { readAllPhotos } from './ai/readAll'
import { AiError, reader as defaultReader, type Page, type Reader } from './ai/readApi'
import { loadRead, saveRead } from './ai/readStore'
import { runSampleAi } from './ai/sampleAi'
import { planSteps, WRITING_STEP } from './ai/steps'
import { hasFindings, writeDraft, writer as defaultWriter, type Writer } from './ai/writeApi'
import { api as defaultApi, type Api, type SavedSummary, type StaffInfo } from './cloud/api'
import { loadStaff, saveStaff, type StaffSession } from './cloud/staffStore'
import { useAutoSave } from './cloud/useAutoSave'
import { AppBar } from './components/AppBar'
import { CaptureScreen } from './components/CaptureScreen'
import { CodeScreen } from './components/CodeScreen'
import { DraftScreen } from './components/DraftScreen'
import { HistoryScreen } from './components/HistoryScreen'
import { PrintSummary } from './components/PrintSummary'
import { ReadScreen } from './components/ReadScreen'
import { StaffBar } from './components/StaffBar'
import { WorkingScreen } from './components/WorkingScreen'
import { shrinkPhoto } from './photo/shrink'
import { MAX_PHOTOS, type Photo } from './photo/types'
import { template } from './summary/config'
import { loadDraft, makeDraft, saveDraft } from './summary/draftStore'
import { emptySummary, normalizeSummary } from './summary/summary'
import type { Draft } from './summary/types'

type Screen = 'capture' | 'working' | 'read' | 'draft' | 'history'

let nextId = 0
const newId = () => `p${Date.now()}-${nextId++}`

interface Props {
  /** The database connection; null runs the app without codes or History. Tests pass a fake. */
  cloud?: Api | null
  /** The AI photo reader (server function); null keeps sample mode. Tests pass a fake. */
  reader?: Reader | null
  /** The AI summary writer (server function); null keeps sample mode. Tests pass a fake. */
  writer?: Writer | null
}

const NOTHING_READ = "The AI couldn't find anything to use on these photos. Please retake them flat and in good light, or fill the form by hand."
const CODE_GONE = 'Your staff code no longer works. Please enter your code again, or ask the doctor in charge.'

export default function App({ cloud = defaultApi, reader = defaultReader, writer = defaultWriter }: Props) {
  const [staff, setStaff] = useState<StaffSession | null>(() => (cloud ? loadStaff() : null))
  const [codeNotice, setCodeNotice] = useState('')
  const [draft, setDraft] = useState<Draft | null>(() => loadDraft(template))
  const [readPages, setReadPages] = useState<Page[] | null>(() => loadRead())
  const [screen, setScreen] = useState<Screen>(() => (draft ? 'draft' : readPages ? 'read' : 'capture'))
  const [photos, setPhotos] = useState<Photo[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [step, setStep] = useState(0)
  const [workSteps, setWorkSteps] = useState<string[]>([])
  /** Why writing the summary didn't work, shown on the "What the AI read" screen. */
  const [readError, setReadError] = useState('')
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
    onCodeRejected: () => signOut(CODE_GONE),
  })

  // Keep the draft in this tab's storage, so a reload doesn't lose it.
  useEffect(() => {
    saveDraft(draft)
  }, [draft])

  useEffect(() => {
    saveRead(readPages)
  }, [readPages])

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

  // The real AI is used when the app is connected (reader, writer and a staff code); otherwise
  // sample mode.
  const useAi = !!(reader && writer && cloud && staff)

  /** After an AI problem: go to `screen`, and show the message there (or sign out). */
  const showAiError = (e: unknown, screen: 'capture' | 'read') => {
    setScreen(screen)
    if ((e as Error)?.name === 'AbortError') return
    if (e instanceof AiError && e.code === 'wrong_code') {
      signOut(CODE_GONE)
      return
    }
    const message = e instanceof AiError ? e.message : 'Something went wrong. Please try again, or fill the form by hand.'
    if (screen === 'read') setReadError(message)
    else setError(message)
  }

  /** Step 6: the AI writes the draft from what it read; then the draft opens. */
  const writeFromPages = async (pages: Page[], signal: AbortSignal) => {
    const summary = await writeDraft(writer!, staff!.code, template, pages, signal)
    setDraft(makeDraft(summary, 'ai'))
    setScreen('draft')
  }

  const startWork = (steps: string[]) => {
    const controller = new AbortController()
    abortRef.current = controller
    setWorkSteps(steps)
    setStep(0)
    setError('')
    setReadError('')
    setScreen('working')
    return controller
  }

  const goAhead = async () => {
    const steps = planSteps(photos.length)
    const controller = startWork(steps)
    let read = false
    try {
      if (useAi && reader && staff) {
        const pages = await readAllPhotos(reader, staff.code, photos, setStep, controller.signal)
        setReadPages(pages)
        read = true
        if (!hasFindings(pages)) {
          setReadError(NOTHING_READ)
          setScreen('read')
          return
        }
        setStep(steps.length - 1)
        await writeFromPages(pages, controller.signal)
        return
      }
      // SAMPLE MODE: no database/AI connection (e.g. on a computer without settings).
      const summary = await runSampleAi(photos.length, setStep, controller.signal)
      setDraft(makeDraft(summary, 'sample'))
      setScreen('draft')
    } catch (e) {
      // Once the photos are read, keep that: a retry only needs the (cheaper) writing step.
      showAiError(e, read ? 'read' : 'capture')
    } finally {
      abortRef.current = null
    }
  }

  const writeAgain = async () => {
    if (!readPages) return
    const controller = startWork([WRITING_STEP])
    try {
      await writeFromPages(readPages, controller.signal)
    } catch (e) {
      showAiError(e, 'read')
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
    setReadPages(null)
    setError('')
    setReadError('')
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
          onBack={screen === 'history' ? () => setScreen(draft ? 'draft' : readPages ? 'read' : 'capture') : undefined}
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
        <WorkingScreen steps={workSteps} current={step} onCancel={() => abortRef.current?.abort()} />
      )}

      {screen === 'read' && readPages && (
        <ReadScreen
          pages={readPages}
          photos={photos}
          error={readError}
          onWrite={useAi && hasFindings(readPages) ? writeAgain : undefined}
          onFillByHand={fillByHand}
          onBack={() => setScreen('capture')}
        />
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
