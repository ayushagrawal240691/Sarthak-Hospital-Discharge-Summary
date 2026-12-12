import { useState } from 'react'
import { findIssues } from '../summary/summary'
import type { SaveState } from '../cloud/useAutoSave'
import type { Draft, Template } from '../summary/types'
import { ConfirmDialog } from './ConfirmDialog'
import { SectionCard } from './SectionCard'

interface Props {
  template: Template
  draft: Draft
  saveState: SaveState
  onRetrySave: () => void
  onChange: (draft: Draft) => void
  onPrint: () => void
  onNewPatient: () => void
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const SAVE_TEXT: Partial<Record<SaveState, string>> = {
  saving: 'Saving to History…',
  saved: '✓ Saved to History',
}

export function DraftScreen({ template, draft, saveState, onRetrySave, onChange, onPrint, onNewPatient }: Props) {
  const [confirm, setConfirm] = useState<'print' | 'new' | null>(null)
  const { unsure, missing } = findIssues(template, draft.summary)
  const allClear = unsure.length === 0 && missing.length === 0

  const issueText = [
    unsure.length ? plural(unsure.length, 'item to check', 'items to check') : '',
    missing.length ? plural(missing.length, 'box to fill', 'boxes to fill') : '',
  ].filter(Boolean).join(' · ')

  return (
    <>
      <main className="screen no-print">
        <div>
          <h1 className="title">{draft.source === 'manual' ? 'Discharge summary' : 'Draft discharge summary'}</h1>
          <p className="hint">Tap <b>Edit</b> on any section to correct it. A doctor must check it before it is signed.</p>
        </div>

        {draft.source === 'sample' && (
          <div className="banner sample">
            Sample mode: the AI isn't connected yet, so this shows a made-up patient. Your photos were not read or sent anywhere.
          </div>
        )}

        <div className={allClear ? 'banner good' : 'banner info'} role="status">
          {allClear ? '✓ Everything checked and filled in.' : `${issueText}. Yellow = check it, red = fill it in.`}
        </div>

        {saveState === 'error' ? (
          <div className="error" role="alert">
            Couldn't save to History (no internet?). It will try again when you make a change.{' '}
            <button className="linkbtn" onClick={onRetrySave}>Try again now</button>
          </div>
        ) : SAVE_TEXT[saveState] ? (
          <div className="savestate" role="status">{SAVE_TEXT[saveState]}</div>
        ) : null}

        {template.sections.map((def) => (
          <SectionCard
            key={def.id}
            def={def}
            data={draft.summary[def.id] ?? {}}
            onChange={(data) => onChange({ ...draft, summary: { ...draft.summary, [def.id]: data } })}
          />
        ))}
      </main>

      <div className="bottombar no-print">
        <button className="btn" onClick={() => setConfirm('new')}>New patient</button>
        <button className="btn primary" onClick={() => (allClear ? onPrint() : setConfirm('print'))}>Print / Save PDF</button>
      </div>

      {confirm === 'print' && (
        <ConfirmDialog
          title="Not everything is checked"
          message={`${issueText}. Print anyway? Empty boxes print as blank lines to fill in by hand.`}
          confirmLabel="Print anyway"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null)
            onPrint()
          }}
        />
      )}
      {confirm === 'new' && (
        <ConfirmDialog
          title="Start a new patient?"
          message={saveState === 'off'
            ? 'This summary and the photos will be cleared from this phone. Print or save it first if you need it.'
            : 'The photos will be cleared from this phone. The summary stays in History.'}
          confirmLabel="Clear and start new"
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null)
            onNewPatient()
          }}
        />
      )}
    </>
  )
}
