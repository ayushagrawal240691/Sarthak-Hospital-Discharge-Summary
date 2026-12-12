import type { Item, Row, SectionData, SectionDef, Summary, SummaryMeta, Template } from './types'

/** Longest text kept in one box, so a bad answer can't flood the page. */
export const MAX_TEXT = 1500
export const MAX_ITEMS = 40

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function cleanText(v: unknown): string {
  return typeof v === 'string' ? v.trim().slice(0, MAX_TEXT) : ''
}

function cleanFrom(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined
  const nums = [...new Set(v.filter((n): n is number => Number.isInteger(n) && n > 0 && n < 100))]
  nums.sort((a, b) => a - b)
  return nums.length ? nums : undefined
}

function cleanUnsure(v: unknown): string | undefined {
  const t = cleanText(v)
  return t ? t.slice(0, 200) : undefined
}

function cleanItem(v: unknown): Item {
  if (typeof v === 'string') return { text: cleanText(v) }
  if (!isObject(v)) return { text: '' }
  const item: Item = { text: cleanText(v.text) }
  const unsure = cleanUnsure(v.unsure)
  const from = cleanFrom(v.from)
  if (unsure) item.unsure = unsure
  if (from) item.from = from
  return item
}

/** An empty section, in the right shape for its kind. */
export function emptySection(def: SectionDef): SectionData {
  switch (def.kind) {
    case 'fields':
      return { fields: Object.fromEntries((def.fields ?? []).map((f) => [f.id, { text: '' }])) }
    case 'text':
      return { items: [{ text: '' }] }
    case 'list':
      return { items: [] }
    case 'table':
      return { rows: [] }
  }
}

/** A blank summary, for typing by hand. */
export function emptySummary(t: Template): Summary {
  return Object.fromEntries(t.sections.map((s) => [s.id, emptySection(s)]))
}

/**
 * Turn anything (sample data, saved data, later the AI's answer) into a summary of exactly the
 * template's shape: unknown sections, fields and columns are dropped, text is trimmed and capped.
 */
export function normalizeSummary(t: Template, raw: unknown): Summary {
  const src = isObject(raw) ? raw : {}
  const out: Summary = {}
  for (const def of t.sections) {
    const s = isObject(src[def.id]) ? (src[def.id] as Record<string, unknown>) : {}
    const data = emptySection(def)
    if (def.kind === 'fields') {
      const fields = isObject(s.fields) ? s.fields : {}
      for (const f of def.fields ?? []) data.fields![f.id] = cleanItem(fields[f.id])
    } else if (def.kind === 'text') {
      const items = Array.isArray(s.items) ? s.items.map(cleanItem) : []
      // A text section is one paragraph: join anything extra into it.
      const first = items[0] ?? { text: '' }
      const rest = items.slice(1).filter((i) => i.text)
      data.items = [rest.length ? { ...first, text: [first.text, ...rest.map((i) => i.text)].join(' ').slice(0, MAX_TEXT) } : first]
    } else if (def.kind === 'list') {
      data.items = (Array.isArray(s.items) ? s.items.map(cleanItem) : []).filter((i) => i.text).slice(0, MAX_ITEMS)
    } else {
      const cols = (def.columns ?? []).map((c) => c.id)
      const rows: Row[] = []
      for (const r of Array.isArray(s.rows) ? s.rows.slice(0, MAX_ITEMS) : []) {
        if (!isObject(r)) continue
        const cellsIn = isObject(r.cells) ? r.cells : {}
        const row: Row = { cells: Object.fromEntries(cols.map((c) => [c, cleanText(cellsIn[c]).slice(0, 300)])) }
        if (!Object.values(row.cells).some(Boolean)) continue
        const unsure = cleanUnsure(r.unsure)
        const from = cleanFrom(r.from)
        if (unsure) row.unsure = unsure
        if (from) row.from = from
        rows.push(row)
      }
      data.rows = rows
    }
    if (s.edited === true) data.edited = true
    out[def.id] = data
  }
  return out
}

export function isSectionEmpty(def: SectionDef, data: SectionData): boolean {
  if (def.kind === 'fields') return !Object.values(data.fields ?? {}).some((i) => i.text)
  if (def.kind === 'table') return !(data.rows ?? []).length
  return !(data.items ?? []).some((i) => i.text)
}

export interface Issue {
  sectionId: string
  label: string
  reason?: string
}

export interface Issues {
  /** Things the AI wasn't sure of. */
  unsure: Issue[]
  /** Required boxes that are empty. */
  missing: Issue[]
}

/** What still needs a person's attention before printing. */
export function findIssues(t: Template, s: Summary): Issues {
  const unsure: Issue[] = []
  const missing: Issue[] = []
  for (const def of t.sections) {
    const data = s[def.id] ?? emptySection(def)
    if (def.kind === 'fields') {
      for (const f of def.fields ?? []) {
        const item = data.fields?.[f.id]
        if (item?.unsure) unsure.push({ sectionId: def.id, label: f.label, reason: item.unsure })
        if (f.required && !item?.text) missing.push({ sectionId: def.id, label: f.label })
      }
    } else if (def.kind === 'table') {
      for (const r of data.rows ?? []) {
        if (r.unsure) unsure.push({ sectionId: def.id, label: Object.values(r.cells)[0] || def.title, reason: r.unsure })
      }
    } else {
      for (const i of data.items ?? []) {
        if (i.unsure) unsure.push({ sectionId: def.id, label: def.title, reason: i.unsure })
      }
    }
    if (def.required && def.kind !== 'fields' && isSectionEmpty(def, data)) {
      missing.push({ sectionId: def.id, label: def.title })
    }
  }
  return { unsure, missing }
}

/** All photo numbers a section came from, for "From photos 1, 5". */
export function sectionSources(data: SectionData): number[] {
  const all = [
    ...Object.values(data.fields ?? {}).flatMap((i) => i.from ?? []),
    ...(data.items ?? []).flatMap((i) => i.from ?? []),
    ...(data.rows ?? []).flatMap((r) => r.from ?? []),
  ]
  return [...new Set(all)].sort((a, b) => a - b)
}

/** A person checked this section and it is right: clear the "Check this" notes. */
export function markChecked(data: SectionData): SectionData {
  const strip = <T extends { unsure?: string }>(x: T): T => {
    const copy = { ...x }
    delete copy.unsure
    return copy
  }
  return {
    ...data,
    fields: data.fields && Object.fromEntries(Object.entries(data.fields).map(([k, v]) => [k, strip(v)])),
    items: data.items?.map(strip),
    rows: data.rows?.map(strip),
  }
}

/** Text at "section" or "section.field", for History. Lists and tables are joined with "; ". */
export function textAt(t: Template, s: Summary, path: string): string {
  const [sectionId, fieldId] = path.split('.')
  const def = t.sections.find((d) => d.id === sectionId)
  const data = s[sectionId]
  if (!def || !data) return ''
  if (fieldId) return data.fields?.[fieldId]?.text ?? ''
  if (def.kind === 'table') {
    const first = def.columns?.[0]?.id
    return (data.rows ?? []).map((r) => (first ? r.cells[first] : '')).filter(Boolean).join('; ')
  }
  if (def.kind === 'fields') return ''
  return (data.items ?? []).map((i) => i.text).filter(Boolean).join('; ')
}

/** The details History lists and searches by. */
export function summaryMeta(t: Template, s: Summary): SummaryMeta {
  const get = (k: keyof SummaryMeta) => textAt(t, s, t.history[k]).slice(0, 200)
  return {
    patient_name: get('patient_name'),
    uhid: get('uhid'),
    admitted_on: get('admitted_on'),
    discharged_on: get('discharged_on'),
    diagnosis: get('diagnosis'),
  }
}

/** True when nothing at all has been written yet (an untouched hand-filled form). */
export function isSummaryEmpty(t: Template, s: Summary): boolean {
  return t.sections.every((def) => isSectionEmpty(def, s[def.id] ?? emptySection(def)))
}

/** Remarks like "High" or "Abnormal" are printed in red. */
export function isAbnormalRemark(text: string): boolean {
  return /^(high|low|abnormal|positive|raised|elevated|reduced)\b/i.test(text.trim())
}
