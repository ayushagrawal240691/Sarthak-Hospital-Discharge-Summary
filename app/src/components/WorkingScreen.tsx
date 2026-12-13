import { useEffect, useState } from 'react'
import { WRITING_STEP } from '../ai/steps'

interface Props {
  steps: string[]
  current: number
  onCancel: () => void
}

/** Shown while the AI reads and writes: seconds counter, the steps, and Cancel. */
export function WorkingScreen({ steps, current, onCancel }: Props) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const started = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500)
    return () => clearInterval(timer)
  }, [])

  const writing = steps[current] === WRITING_STEP
  return (
    <main className="screen">
      <div className="wait">
        <div className="ring" aria-hidden="true"><span>{seconds}s</span></div>
        <h1 className="title" aria-live="polite">{writing ? 'Writing the summary…' : 'Reading the papers…'}</h1>
        <p className="hint">Usually under a minute. Keep this screen open and the phone awake.</p>
        <ul className="steps">
          {steps.map((s, i) => {
            const state = i < current ? 'done' : i === current ? 'now' : 'todo'
            return (
              <li key={s} className={state}>
                <span className="dot" aria-hidden="true">{state === 'done' ? '✓' : state === 'now' ? '•' : ''}</span>
                {s}
                {state === 'done' && <span className="sr-only"> (done)</span>}
              </li>
            )
          })}
        </ul>
        <button className="btn danger" onClick={onCancel}>Cancel</button>
      </div>
    </main>
  )
}
