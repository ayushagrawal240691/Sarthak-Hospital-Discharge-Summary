import { useEffect, useState } from 'react'
import { CloudError, type Api, type HistoryItem, type SavedSummary } from '../cloud/api'
import { ConfirmDialog } from './ConfirmDialog'

const PAGE = 30

interface Props {
  api: Api
  code: string
  isAdmin: boolean
  onOpen: (saved: SavedSummary) => void
}

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

const message = (e: unknown) => (e instanceof CloudError ? e.message : 'Something went wrong. Please try again.')

/** Every summary made with the app, newest first. Tap one to open, correct or reprint it. */
export function HistoryScreen({ api, code, isAdmin, onOpen }: Props) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<HistoryItem[]>([])
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const [opening, setOpening] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<HistoryItem | null>(null)
  const [reload, setReload] = useState(0)

  // Search a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  // Load the first page whenever the search changes (or Try again is tapped).
  const requestKey = `${query}\u0000${reload}`
  const loading = loadingMore || loadedFor !== requestKey
  useEffect(() => {
    let current = true
    api.listSummaries(code, query, PAGE, 0)
      .then((list) => {
        if (!current) return
        setItems(list)
        setMore(list.length === PAGE)
        setError('')
      })
      .catch((e) => current && setError(message(e)))
      .finally(() => current && setLoadedFor(requestKey))
    return () => {
      current = false
    }
  }, [api, code, query, requestKey])

  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const list = await api.listSummaries(code, query, PAGE, items.length)
      setItems((prev) => [...prev, ...list])
      setMore(list.length === PAGE)
    } catch (e) {
      setError(message(e))
    } finally {
      setLoadingMore(false)
    }
  }

  const open = async (item: HistoryItem) => {
    setOpening(item.id)
    setError('')
    try {
      onOpen(await api.getSummary(code, item.id))
    } catch (e) {
      setError(message(e))
      setOpening(null)
    }
  }

  const remove = async (item: HistoryItem) => {
    setDeleting(null)
    try {
      await api.deleteSummary(code, item.id)
      setItems((prev) => prev.filter((i) => i.id !== item.id))
    } catch (e) {
      setError(message(e))
    }
  }

  return (
    <main className="screen">
      <div>
        <h1 className="title">History</h1>
        <p className="hint">Every discharge summary made with this app, newest first. Tap one to open, correct or print it again.</p>
      </div>

      <label className="search">
        <span className="sr-only">Search by patient name or UHID</span>
        <input type="search" placeholder="Search by patient name or UHID" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>

      {error && (
        <div className="error" role="alert">
          {error}{' '}
          <button className="linkbtn" onClick={() => setReload((n) => n + 1)}>Try again</button>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="empty-photos">{query ? `Nothing found for "${query}".` : 'No summaries yet. They appear here as soon as one is made.'}</div>
      )}

      <ul className="history">
        {items.map((item) => (
          <li key={item.id} className="hcard">
            <button className="hmain" onClick={() => open(item)} disabled={opening !== null} aria-label={`Open summary for ${item.patient_name || 'unnamed patient'}`}>
              <div className="hrow">
                <b className="hname">{item.patient_name || 'No name yet'}</b>
                {item.source === 'sample' && <span className="chip sample">Sample</span>}
                <span className={`chip ${item.status}`}>{item.status === 'printed' ? 'Printed' : 'Draft'}</span>
              </div>
              <div className="hmeta">
                {[item.uhid, item.admitted_on && `Adm ${item.admitted_on}`, item.discharged_on && `Dis ${item.discharged_on}`].filter(Boolean).join(' · ') || 'No details yet'}
              </div>
              {item.diagnosis && <div className="hdx">{item.diagnosis}</div>}
              <div className="hby">
                Made by {item.created_by_label} ··{item.created_by_hint} · {formatWhen(item.created_at)}
                {item.updated_by_label !== item.created_by_label && <> · last changed by {item.updated_by_label}</>}
              </div>
              {opening === item.id && <div className="busy">Opening…</div>}
            </button>
            {isAdmin && (
              <button className="btn small danger hdel" onClick={() => setDeleting(item)} aria-label={`Delete summary for ${item.patient_name || 'unnamed patient'}`}>
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>

      {loading && <div className="busy" role="status">Loading…</div>}
      {more && !loading && <button className="btn" onClick={loadMore}>Show older summaries</button>}

      {deleting && (
        <ConfirmDialog
          title="Delete this summary?"
          message={`${deleting.patient_name || 'This summary'} will be removed from History for everyone. This can't be undone.`}
          confirmLabel="Delete"
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove(deleting)}
        />
      )}
    </main>
  )
}
