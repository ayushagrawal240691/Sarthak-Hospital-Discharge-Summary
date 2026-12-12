import { useState } from 'react'
import { isAbnormalRemark, isSectionEmpty, markChecked, sectionSources } from '../summary/summary'
import type { SectionData, SectionDef } from '../summary/types'
import { SectionEditor } from './SectionEditor'

interface Props {
  def: SectionDef
  data: SectionData
  onChange: (data: SectionData) => void
}

const Flag = ({ reason }: { reason: string }) => (
  <div className="flag"><b>Check this:</b> {reason}</div>
)

/** One section of the draft on the phone: read it, edit it, or confirm it. */
export function SectionCard({ def, data, onChange }: Props) {
  const [editing, setEditing] = useState(false)

  const hasUnsure =
    Object.values(data.fields ?? {}).some((i) => i.unsure) ||
    (data.items ?? []).some((i) => i.unsure) ||
    (data.rows ?? []).some((r) => r.unsure)
  const empty = isSectionEmpty(def, data)
  const missingRequired = def.kind === 'fields'
    ? (def.fields ?? []).some((f) => f.required && !data.fields?.[f.id]?.text)
    : !!def.required && empty
  const sources = sectionSources(data)

  return (
    <section className={`card${missingRequired ? ' missing' : hasUnsure ? ' attention' : ''}`} aria-labelledby={`sec-${def.id}`}>
      <div className="card-head">
        <h3 id={`sec-${def.id}`}>{def.title}</h3>
        {data.edited && <span className="tag">Edited</span>}
      </div>

      {editing ? (
        <SectionEditor
          def={def}
          data={data}
          onCancel={() => setEditing(false)}
          onSave={(d) => {
            onChange(d)
            setEditing(false)
          }}
        />
      ) : (
        <>
          {def.kind === 'fields' && (
            <dl className="kv">
              {(def.fields ?? []).map((f) => {
                const item = data.fields?.[f.id]
                return (
                  <div key={f.id} style={{ display: 'contents' }}>
                    <dt>{f.label}</dt>
                    <dd>
                      {item?.text ? item.text : f.required ? <span className="need">Please fill in</span> : <span className="empty">—</span>}
                      {item?.unsure && <Flag reason={item.unsure} />}
                    </dd>
                  </div>
                )
              })}
            </dl>
          )}

          {def.kind === 'text' && (
            data.items?.[0]?.text ? (
              <>
                <p>{data.items[0].text}</p>
                {data.items[0].unsure && <Flag reason={data.items[0].unsure} />}
              </>
            ) : def.required ? (
              <div className="need">Not found in the papers: please fill in</div>
            ) : (
              <p className="empty">Nothing yet. Tap Edit to add.</p>
            )
          )}

          {def.kind === 'list' && (
            empty ? (
              def.required ? <div className="need">Not found in the papers: please fill in</div> : <p className="empty">Nothing yet. Tap Edit to add.</p>
            ) : (
              <ul>
                {(data.items ?? []).map((i, n) => (
                  <li key={n}>
                    {i.text}
                    {i.unsure && <Flag reason={i.unsure} />}
                  </li>
                ))}
              </ul>
            )
          )}

          {def.kind === 'table' && (
            empty ? (
              def.required ? <div className="need">Not found in the papers: please fill in</div> : <p className="empty">Nothing yet. Tap Edit to add.</p>
            ) : (
              <div>
                {(data.rows ?? []).map((r, n) => {
                  const [first, ...rest] = def.columns ?? []
                  return (
                    <div key={n} className="trow">
                      <b>{first ? r.cells[first.id] : ''}</b>{' '}
                      <span className="meta">
                        {rest.map((c) => r.cells[c.id]).filter(Boolean).map((v, k) => (
                          <span key={k} className={isAbnormalRemark(v) ? 'abn' : undefined}>{k > 0 ? ' · ' : ''}{v}</span>
                        ))}
                      </span>
                      {r.unsure && <Flag reason={r.unsure} />}
                    </div>
                  )
                })}
              </div>
            )
          )}

          {sources.length > 0 && <div className="src">From {sources.length === 1 ? 'photo' : 'photos'} {sources.join(', ')}</div>}

          <div className="card-actions">
            <button className="btn small" onClick={() => setEditing(true)}>Edit</button>
            {hasUnsure && (
              <button className="btn small primary" onClick={() => onChange({ ...markChecked(data), edited: data.edited })}>Looks right</button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
