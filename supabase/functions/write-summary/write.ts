// What "write-summary" accepts from the app, what it asks the AI, and how it tidies the answer.
// The app sends the template's sections with each request, so a new template (roadmap step 7)
// needs no change here. Kept apart from index.ts (no Deno-only code) so it is easy to test.
import type { Message } from '../_shared/ai.ts'
import { type Page, tidyPages } from '../read-documents/read.ts'

export const KINDS = ['fields', 'text', 'list', 'table'] as const
export type Kind = typeof KINDS[number]

export interface Part {
  id: string
  label: string
  required?: boolean
}

export interface SectionIn {
  id: string
  title: string
  kind: Kind
  required?: boolean
  /** For "fields" sections. */
  fields?: Part[]
  /** For "table" sections. */
  columns?: Part[]
}

export interface WriteRequest {
  code: string
  sections: SectionIn[]
  pages: Page[]
}

export const LIMITS = { sections: 30, parts: 20, title: 80, pages: 20, items: 40, text: 1500, cell: 300, unsure: 200 }
const ID = /^[A-Za-z][A-Za-z0-9_]{0,39}$/

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function parseParts(v: unknown): Part[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > LIMITS.parts) return null
  const seen = new Set<string>()
  const out: Part[] = []
  for (const p of v) {
    if (!isObject(p)) return null
    const id = str(p.id)
    const label = str(p.label).trim()
    if (!ID.test(id) || seen.has(id) || !label || label.length > LIMITS.title) return null
    seen.add(id)
    out.push({ id, label, ...(p.required === true ? { required: true } : {}) })
  }
  return out
}

/** Checks the template's sections the app sent. Returns them, or null if anything is wrong. */
export function parseSections(v: unknown): SectionIn[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > LIMITS.sections) return null
  const seen = new Set<string>()
  const out: SectionIn[] = []
  for (const s of v) {
    if (!isObject(s)) return null
    const id = str(s.id)
    const title = str(s.title).trim()
    const kind = str(s.kind) as Kind
    if (!ID.test(id) || seen.has(id) || !title || title.length > LIMITS.title || !KINDS.includes(kind)) return null
    seen.add(id)
    const section: SectionIn = { id, title, kind, ...(s.required === true ? { required: true } : {}) }
    if (kind === 'fields') {
      const fields = parseParts(s.fields)
      if (!fields) return null
      section.fields = fields
    }
    if (kind === 'table') {
      const columns = parseParts(s.columns)
      if (!columns) return null
      section.columns = columns
    }
    out.push(section)
  }
  return out
}

/** Checks what the app sent. Returns the request, or null if anything is wrong. */
export function parseWriteRequest(body: unknown): WriteRequest | null {
  if (!isObject(body)) return null
  const code = str(body.code).trim()
  if (code.length < 1 || code.length > 40) return null
  const sections = parseSections(body.sections)
  if (!sections) return null
  if (!Array.isArray(body.pages) || body.pages.length < 1 || body.pages.length > LIMITS.pages) return null
  const numbers: number[] = []
  for (const p of body.pages) {
    const n = isObject(p) ? p.photo : undefined
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 20 || numbers.includes(n)) return null
    numbers.push(n)
  }
  // The same tidying as after reading: known kinds and types only, text capped.
  const pages = tidyPages({ pages: body.pages }, numbers)
  if (!pages.some((p) => p.findings.length)) return null // nothing to write from
  return { code, sections, pages }
}

// ---- The answer's shape, built from the template ----

const ITEM = {
  type: 'object',
  additionalProperties: false,
  required: ['text', 'unsure', 'from'],
  properties: {
    text: { type: 'string' },
    unsure: { type: 'string' },
    from: { type: 'array', items: { type: 'integer' } },
  },
}

const strictObject = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
})

function sectionSchema(s: SectionIn): Record<string, unknown> {
  switch (s.kind) {
    case 'fields':
      return strictObject({ fields: strictObject(Object.fromEntries(s.fields!.map((f) => [f.id, ITEM]))) })
    case 'text':
    case 'list':
      return strictObject({ items: { type: 'array', items: ITEM } })
    case 'table':
      return strictObject({
        rows: {
          type: 'array',
          items: strictObject({
            cells: strictObject(Object.fromEntries(s.columns!.map((c) => [c.id, { type: 'string' }]))),
            unsure: { type: 'string' },
            from: { type: 'array', items: { type: 'integer' } },
          }),
        },
      })
  }
}

/** The exact shape the AI must answer in: one entry per template section. */
export function summarySchema(sections: SectionIn[]): Record<string, unknown> {
  return strictObject(Object.fromEntries(sections.map((s) => [s.id, sectionSchema(s)])))
}

// ---- What the AI is asked ----

export const SYSTEM_PROMPT = `You prepare the draft of a hospital discharge summary for Sarthak Hospital, Satna, India. You are given what was read from photos of the patient's papers (prescriptions, case sheets, lab and scan reports, operation notes, nursing charts). A doctor checks and corrects your draft before signing it.

RULES, most important first:
1. Use only facts in the readings. Never invent or "complete" a medicine, dose, duration, test result, date, name, diagnosis or procedure. A wrong dose can harm a patient. If the papers say nothing for a section or field, leave it empty: "" for text, [] for lists and tables.
2. "unsure": copy over any doubt from the reading, and add one when the papers disagree or you had to choose, e.g. "two admission dates: 03/12 and 04/12" or "dose handwritten, unclear". When sure, "unsure" is "".
3. "from": the photo numbers each item or row came from, e.g. [2, 5].
4. When papers disagree, prefer the most recent dated paper, and say so in "unsure".
5. Discharge medicines: only medicines prescribed to take home (readings marked discharge_medicine, or a discharge prescription). Never list medicines that were only given in hospital. Copy names, strengths, doses, timings (1-0-1, BD, HS, SOS) and durations exactly as read; put each part in its own column.
6. Investigations: one row per test with its result and unit. If a test was done more than once, give the latest result and put the earlier one in the remark (e.g. "was 2.1 on 03/12"). Give scan reports as their impression. Dates as dd/mm/yyyy when the full date is clear, otherwise as read.
7. Paragraph sections (course in hospital, examination, history, condition at discharge): 2 to 5 short sentences in plain clinical English, built only from the facts read. "Condition at discharge" only if the papers state it; otherwise "".
8. Keep abbreviations and brand names as written. Don't add advice, warnings or follow-up dates of your own. Leave out hospital letterheads and staff phone numbers.`

function describeSections(sections: SectionIn[]): string {
  return sections.map((s) => {
    const req = s.required ? ', required' : ''
    if (s.kind === 'fields') {
      return `- "${s.id}": ${s.title} (fields: ${s.fields!.map((f) => `${f.id} = ${f.label}`).join('; ')})`
    }
    if (s.kind === 'table') {
      return `- "${s.id}": ${s.title} (table; columns: ${s.columns!.map((c) => `${c.id} = ${c.label}`).join('; ')}${req})`
    }
    const kind = s.kind === 'text' ? 'one paragraph' : 'list of short items'
    return `- "${s.id}": ${s.title} (${kind}${req})`
  }).join('\n')
}

function describePages(pages: Page[]): string {
  return pages.map((p) => {
    const head = `Photo ${p.photo} (${p.kind}${p.date ? `, dated ${p.date}` : ''}${p.title ? `, "${p.title}"` : ''}):`
    if (!p.findings.length) return `${head}\n- nothing readable`
    const lines = p.findings.map((f) =>
      `- [${f.type}] ${f.label}${f.label && f.text ? ': ' : ''}${f.text}${f.unsure ? ` (unsure: ${f.unsure})` : ''}`
    )
    return [head, ...lines].join('\n')
  }).join('\n\n')
}

export function buildMessages(req: WriteRequest): Message[] {
  const text = `SECTIONS of the discharge summary, in order:\n${describeSections(req.sections)}\n\n` +
    `READINGS from the photos:\n${describePages(req.pages)}\n\nWrite the draft. Answer with JSON only.`
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: text },
  ]
}

// ---- Tidying the answer ----

export interface Item {
  text: string
  unsure?: string
  from?: number[]
}

export interface Row {
  cells: Record<string, string>
  unsure?: string
  from?: number[]
}

export interface SectionData {
  fields?: Record<string, Item>
  items?: Item[]
  rows?: Row[]
}

const clean = (v: unknown, max: number) => str(v).replace(/[ \t]+/g, ' ').trim().slice(0, max)

function cleanFrom(v: unknown, photos: number[]): number[] | undefined {
  if (!Array.isArray(v)) return undefined
  const nums = [...new Set(v.filter((n): n is number => typeof n === 'number' && photos.includes(n)))].sort((a, b) => a - b)
  return nums.length ? nums : undefined
}

function cleanItem(v: unknown, photos: number[]): Item {
  const x = typeof v === 'string' ? { text: v } : isObject(v) ? v : {}
  const item: Item = { text: clean(x.text, LIMITS.text) }
  const unsure = clean(x.unsure, LIMITS.unsure)
  const from = cleanFrom(x.from, photos)
  if (unsure) item.unsure = unsure
  if (from) item.from = from
  return item
}

/** dd/mm/yyyy (or dd-mm-yy, dd.mm.yyyy) as a sortable number; null when it isn't such a date. */
export function dateKey(text: string): number | null {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/.exec(text)
  if (!m) return null
  const [d, mo] = [Number(m[1]), Number(m[2])]
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null
  return y * 10000 + mo * 100 + d
}

/** Oldest first; rows without a clear date keep their order, after the dated ones. */
function sortByDate(rows: Row[]): Row[] {
  const keyed = rows.map((row, i) => ({ row, i, key: dateKey(row.cells.date ?? '') }))
  keyed.sort((a, b) => {
    if (a.key === null || b.key === null) return a.key === null ? (b.key === null ? a.i - b.i : 1) : -1
    return a.key - b.key || a.i - b.i
  })
  return keyed.map((k) => k.row)
}

/**
 * Tidies the AI's answer into the summary's shape: only the template's sections, fields and
 * columns; text trimmed and capped; photo numbers only of photos that were read; empty list
 * items and rows dropped; tables with a "date" column sorted oldest first.
 */
export function tidySummary(raw: unknown, sections: SectionIn[], photos: number[]): Record<string, SectionData> {
  const src = isObject(raw) ? raw : {}
  const out: Record<string, SectionData> = {}
  for (const s of sections) {
    const data = isObject(src[s.id]) ? src[s.id] as Record<string, unknown> : {}
    if (s.kind === 'fields') {
      const fields = isObject(data.fields) ? data.fields : {}
      out[s.id] = { fields: Object.fromEntries(s.fields!.map((f) => [f.id, cleanItem(fields[f.id], photos)])) }
    } else if (s.kind === 'text' || s.kind === 'list') {
      const items = (Array.isArray(data.items) ? data.items : []).map((i) => cleanItem(i, photos)).filter((i) => i.text)
      out[s.id] = { items: items.slice(0, LIMITS.items) }
    } else {
      const rows: Row[] = []
      for (const r of Array.isArray(data.rows) ? data.rows : []) {
        if (!isObject(r)) continue
        const cellsIn = isObject(r.cells) ? r.cells : {}
        const row: Row = { cells: Object.fromEntries(s.columns!.map((c) => [c.id, clean(cellsIn[c.id], LIMITS.cell)])) }
        if (!Object.values(row.cells).some(Boolean)) continue
        const unsure = clean(r.unsure, LIMITS.unsure)
        const from = cleanFrom(r.from, photos)
        if (unsure) row.unsure = unsure
        if (from) row.from = from
        rows.push(row)
        if (rows.length >= LIMITS.items) break
      }
      out[s.id] = { rows: s.columns!.some((c) => c.id === 'date') ? sortByDate(rows) : rows }
    }
  }
  return out
}
