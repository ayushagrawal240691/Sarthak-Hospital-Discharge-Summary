import type { ReactNode } from 'react'
import { hospital } from '../summary/config'
import { isAbnormalRemark } from '../summary/summary'
import type { DraftSource, SectionData, SectionDef, Summary, Template } from '../summary/types'
import { Logo } from './AppBar'

interface Props {
  template: Template
  summary: Summary
  source: DraftSource
}

const Blank = () => <span className="blank-line" />

function SectionBody({ def, data }: { def: SectionDef; data: SectionData }): ReactNode {
  if (def.kind === 'text') {
    const t = data.items?.[0]?.text
    return <p>{t || <Blank />}</p>
  }
  if (def.kind === 'list') {
    const items = (data.items ?? []).filter((i) => i.text)
    return items.length ? <ul>{items.map((i, n) => <li key={n}>{i.text}</li>)}</ul> : <p><Blank /></p>
  }
  if (def.kind === 'table') {
    const cols = def.columns ?? []
    const rows = data.rows ?? []
    if (!rows.length) return <p><Blank /></p>
    return (
      <table>
        <thead><tr>{cols.map((c) => <th key={c.id}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n}>
              {cols.map((c) => (
                <td key={c.id} className={isAbnormalRemark(r.cells[c.id] ?? '') ? 'abn' : undefined}>{r.cells[c.id]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
  return null
}

/** Patient details as a 4-column table: label, value, label, value. */
function FieldsTable({ def, data }: { def: SectionDef; data: SectionData }) {
  const fields = def.fields ?? []
  const pairs: (typeof fields)[] = []
  for (let i = 0; i < fields.length; i += 2) pairs.push(fields.slice(i, i + 2))
  return (
    <table>
      <tbody>
        {pairs.map((pair, n) => (
          <tr key={n}>
            {pair.map((f, k) => [
              <td key={`k${k}`} className="k">{f.label}</td>,
              <td key={`v${k}`} colSpan={pair.length === 1 ? 3 : 1}>{data.fields?.[f.id]?.text || ''}</td>,
            ])}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The A4 page that prints (hidden on screen). Built from the template, so a new template needs no code. */
export function PrintSummary({ template, summary, source }: Props) {
  const blocks: ReactNode[] = []
  const secs = template.sections
  for (let i = 0; i < secs.length; i++) {
    const def = secs[i]
    const data = summary[def.id] ?? {}
    if (def.kind === 'fields') {
      blocks.push(<FieldsTable key={def.id} def={def} data={data} />)
      continue
    }
    const one = (d: SectionDef) => (
      <div className="sec" key={d.id}>
        <h4>{d.title}</h4>
        <SectionBody def={d} data={summary[d.id] ?? {}} />
      </div>
    )
    const next = secs[i + 1]
    if (def.half && next?.half && next.kind !== 'fields') {
      blocks.push(<div className="pair" key={`${def.id}+${next.id}`}>{one(def)}{one(next)}</div>)
      i++
    } else {
      blocks.push(one(def))
    }
  }

  const contact = [hospital.address, hospital.phone, hospital.registration && `Reg. No. ${hospital.registration}`].filter(Boolean)

  return (
    <article className="a4 print-only" aria-hidden="true">
      {source === 'sample' && <div className="sample-mark">SAMPLE: MADE-UP PATIENT, NOT A REAL RECORD</div>}
      <div className="lh">
        <Logo height={56} />
        <div className="who">
          <b>{hospital.name}</b>
          {hospital.city}
          {contact.map((c) => <div key={c}>{c}</div>)}
        </div>
      </div>
      <div className="doc-title">{template.title.toUpperCase()}</div>
      {blocks}
      <div className="sign">{template.signatures.map((s) => <div key={s}>{s}</div>)}</div>
      <div className="foot">{template.footer}</div>
    </article>
  )
}
