import { useState } from 'react'
import type { Item, Row, SectionData, SectionDef } from '../summary/types'

interface Props {
  def: SectionDef
  data: SectionData
  onSave: (data: SectionData) => void
  onCancel: () => void
}

const linesOf = (items: Item[] = []) => items.map((i) => i.text).join('\n')

/** Edit one section. Saving marks it as checked by staff (clears "Check this"). */
export function SectionEditor({ def, data, onSave, onCancel }: Props) {
  const [fields, setFields] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(data.fields ?? {}).map(([k, v]) => [k, v.text])),
  )
  const [text, setText] = useState(() => (def.kind === 'text' ? (data.items?.[0]?.text ?? '') : linesOf(data.items)))
  const [rows, setRows] = useState<Row[]>(() => data.rows ?? [])

  const columns = def.columns ?? []
  const emptyRow = (): Row => ({ cells: Object.fromEntries(columns.map((c) => [c.id, ''])) })

  const save = () => {
    if (def.kind === 'fields') {
      onSave({
        edited: true,
        fields: Object.fromEntries((def.fields ?? []).map((f) => {
          const before = data.fields?.[f.id]
          const value = (fields[f.id] ?? '').trim()
          // Keep where it came from only if the text wasn't changed.
          return [f.id, before && before.text === value && before.from ? { text: value, from: before.from } : { text: value }]
        })),
      })
    } else if (def.kind === 'text') {
      onSave({ edited: true, items: [{ text: text.trim() }] })
    } else if (def.kind === 'list') {
      onSave({ edited: true, items: text.split('\n').map((t) => t.trim()).filter(Boolean).map((t) => ({ text: t })) })
    } else {
      const kept = rows
        .map((r) => ({ cells: Object.fromEntries(columns.map((c) => [c.id, (r.cells[c.id] ?? '').trim()])), ...(r.from ? { from: r.from } : {}) }))
        .filter((r) => Object.values(r.cells).some(Boolean))
      onSave({ edited: true, rows: kept })
    }
  }

  return (
    <div className="edit">
      {def.kind === 'fields' &&
        (def.fields ?? []).map((f) => (
          <label key={f.id}>
            {f.label}{f.required ? ' *' : ''}
            <input value={fields[f.id] ?? ''} onChange={(e) => setFields({ ...fields, [f.id]: e.target.value })} />
          </label>
        ))}

      {def.kind === 'text' && (
        <label>
          {def.title}
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} />
        </label>
      )}

      {def.kind === 'list' && (
        <label>
          {def.title} (one per line)
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} />
        </label>
      )}

      {def.kind === 'table' && (
        <>
          {rows.map((r, ri) => (
            <fieldset key={ri}>
              <legend>{def.title} · {ri + 1}</legend>
              {columns.map((c) => (
                <label key={c.id}>
                  {c.label}
                  <input
                    value={r.cells[c.id] ?? ''}
                    onChange={(e) => setRows(rows.map((x, xi) => (xi === ri ? { ...x, cells: { ...x.cells, [c.id]: e.target.value } } : x)))}
                  />
                </label>
              ))}
              <button className="btn small danger" onClick={() => setRows(rows.filter((_, xi) => xi !== ri))}>Remove this row</button>
            </fieldset>
          ))}
          <button className="btn small" onClick={() => setRows([...rows, emptyRow()])}>+ Add a row</button>
        </>
      )}

      <div className="row">
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn primary" onClick={save}>Save</button>
      </div>
    </div>
  )
}
