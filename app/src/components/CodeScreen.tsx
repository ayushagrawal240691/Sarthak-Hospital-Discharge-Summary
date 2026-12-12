import { useState, type FormEvent } from 'react'
import { CloudError, type Api, type StaffInfo } from '../cloud/api'

interface Props {
  api: Api
  /** Shown above the box, e.g. when a saved code stopped working. */
  notice?: string
  onSignedIn: (code: string, staff: StaffInfo) => void
}

/** Enter your staff code (once per phone). */
export function CodeScreen({ api, notice, onSignedIn }: Props) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = code.trim()
    if (!trimmed) return
    setBusy(true)
    setError('')
    try {
      const staff = await api.checkCode(trimmed)
      onSignedIn(trimmed, staff)
    } catch (err) {
      setError(err instanceof CloudError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="screen">
      <div>
        <h1 className="title">Enter your staff code</h1>
        <p className="hint">Ask the doctor in charge for your code. This phone remembers it until you tap <b>Switch staff</b>.</p>
      </div>
      {notice && <div className="banner info" role="status">{notice}</div>}
      <form className="edit" onSubmit={submit}>
        <label>
          Staff code
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            maxLength={20}
            autoFocus
          />
        </label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy || !code.trim()}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
      </form>
    </main>
  )
}
