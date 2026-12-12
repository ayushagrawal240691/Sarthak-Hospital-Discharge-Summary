// What "read-documents" asks the AI, what it accepts from the app, and how it tidies the answer.
// Kept apart from index.ts (no Deno-only code) so it is easy to test.
import type { Content, Message } from '../_shared/ai.ts'

/** Photos per request: small batches keep each request quick and within the AI's limits. The app sends batches of this size. */
export const MAX_PHOTOS_PER_REQUEST = 3
/** A shrunk photo (1280 px, JPEG 0.8) is usually 150–400 KB; base64 adds a third. */
export const MAX_IMAGE_CHARS = 2_000_000

export const PAGE_KINDS = [
  'prescription', 'case_sheet', 'lab_report', 'imaging_report', 'procedure_note',
  'discharge_note', 'nursing_chart', 'other', 'unreadable',
] as const
export const FINDING_TYPES = [
  'patient', 'diagnosis', 'complaint', 'history', 'examination', 'investigation', 'procedure',
  'hospital_medicine', 'discharge_medicine', 'vital', 'advice', 'note',
] as const

export type PageKind = typeof PAGE_KINDS[number]
export type FindingType = typeof FINDING_TYPES[number]

export interface Finding {
  type: FindingType
  label: string
  text: string
  /** Why it isn't sure; '' when sure. */
  unsure: string
}

export interface Page {
  photo: number
  kind: PageKind
  date: string
  title: string
  findings: Finding[]
}

export interface PhotoIn {
  /** The photo's number on the phone (1, 2, 3…), so findings can point back to it. */
  n: number
  /** data:image/jpeg;base64,… */
  image: string
}

export interface ReadRequest {
  code: string
  photos: PhotoIn[]
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Checks what the app sent. Returns the request, or null if anything is wrong. */
export function parseRequest(body: unknown): ReadRequest | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const code = str(b.code).trim()
  if (code.length < 1 || code.length > 40) return null
  if (!Array.isArray(b.photos) || b.photos.length < 1 || b.photos.length > MAX_PHOTOS_PER_REQUEST) return null
  const seen = new Set<number>()
  const photos: PhotoIn[] = []
  for (const p of b.photos) {
    if (!p || typeof p !== 'object') return null
    const { n, image } = p as Record<string, unknown>
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 20 || seen.has(n)) return null
    if (typeof image !== 'string' || image.length > MAX_IMAGE_CHARS) return null
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) return null
    seen.add(n)
    photos.push({ n, image })
  }
  return { code, photos }
}

/** The exact shape the AI must answer in. */
export const PAGES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['pages'],
  properties: {
    pages: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['photo', 'kind', 'date', 'title', 'findings'],
        properties: {
          photo: { type: 'integer' },
          kind: { type: 'string', enum: [...PAGE_KINDS] },
          date: { type: 'string' },
          title: { type: 'string' },
          findings: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['type', 'label', 'text', 'unsure'],
              properties: {
                type: { type: 'string', enum: [...FINDING_TYPES] },
                label: { type: 'string' },
                text: { type: 'string' },
                unsure: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
}

export const SYSTEM_PROMPT = `You read photos of hospital papers from Sarthak Hospital, Satna, India: prescriptions, case sheets, lab reports, scan reports, operation notes, nursing charts and discharge notes. A doctor uses your reading to prepare a discharge summary, and checks it before signing.

RULES, most important first:
1. Copy only what is written on the paper. Never guess or add a medicine, dose, number, test result, date or name you cannot see. A wrong dose can harm a patient.
2. If something is hard to read (handwriting, blur, cut off, faint), still give your best reading in "text", and say why in "unsure", e.g. "handwritten, dose unclear" or "last digit cut off". When you are sure, "unsure" is "".
3. Keep strengths, units, timings and durations exactly as written: 500 mg, 5 ml, 1-0-1, BD, TDS, HS, SOS, x 5 days, before food. Keep brand names as written. Don't expand or translate abbreviations.
4. Dates: write them as on the paper. Indian papers write day/month/year (05/03/2026 is 5 March 2026).
5. Give exactly one entry in "pages" for every photo, with its photo number. If a photo is not a medical paper, or can't be read at all, use kind "unreadable" with no findings.
6. List what is on the page. Don't explain, give advice, or add anything of your own. Ignore printed hospital letterheads, logos and staff phone numbers.

FOR EACH PHOTO:
- kind: prescription, case_sheet, lab_report, imaging_report (X-ray, USG, CT, MRI, ECG, echo), procedure_note (operation or procedure), discharge_note, nursing_chart, other or unreadable.
- date: the main date on the page as written, or "".
- title: a few words, e.g. "CBC report", "USG KUB", "OT note: URSL", "Discharge prescription".

FINDINGS (one per item; "label" is the name, "text" is the value):
- patient: name, age/sex, UHID or IP number, ward/bed, date of admission, date of discharge, consultant, department. e.g. label "Age/Sex", text "45 Y / M".
- diagnosis: each diagnosis or provisional diagnosis, as written.
- complaint: presenting complaints with duration.
- history: past illnesses, allergies, previous operations.
- examination: examination findings on admission.
- investigation: one test per finding. label = test name (e.g. "Hb", "S. Creatinine", "USG KUB"); text = the result with unit, and the normal range or date if shown. For scan reports, text = the impression.
- procedure: name of the operation or procedure in label; date, findings and anaesthesia in text.
- hospital_medicine: medicines given during the stay (injections, IV fluids, drug charts).
- discharge_medicine: medicines prescribed to take home. label = name and strength as written (e.g. "Tab Pan 40"); text = dose, how often, when, how long (e.g. "1-0-0 before breakfast x 15 days").
- vital: pulse, BP, temperature, SpO2, with the time or date if shown.
- advice: follow-up date, diet, activity, warning signs, stent removal date and similar.
- note: anything else a doctor would need for the summary.`

/** The user message: each photo labelled with its number, then the photo itself. */
export function buildMessages(photos: PhotoIn[]): Message[] {
  const parts: Content[] = [{ type: 'text', text: `Read these ${photos.length} photo(s). Answer with JSON only.` }]
  for (const p of photos) {
    parts.push({ type: 'text', text: `Photo ${p.n}:` })
    parts.push({ type: 'image_url', image_url: { url: p.image } })
  }
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: parts },
  ]
}

const LIMITS = { title: 120, date: 40, label: 120, text: 500, unsure: 160, findings: 80 }

const clean = (v: unknown, max: number) => str(v).replace(/\s+/g, ' ').trim().slice(0, max)

/**
 * Tidies the AI's answer: only the photos that were sent, each exactly once, in order; known
 * kinds and types only; text trimmed and capped. A photo the AI skipped shows as unreadable.
 */
export function tidyPages(raw: unknown, sent: number[]): Page[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { pages?: unknown }).pages)
    ? (raw as { pages: unknown[] }).pages
    : []
  const byPhoto = new Map<number, Page>()
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const photo = Number(r.photo)
    if (!sent.includes(photo) || byPhoto.has(photo)) continue
    const kind = (PAGE_KINDS as readonly string[]).includes(str(r.kind)) ? str(r.kind) as PageKind : 'other'
    const findings: Finding[] = []
    for (const f of Array.isArray(r.findings) ? r.findings : []) {
      if (!f || typeof f !== 'object') continue
      const x = f as Record<string, unknown>
      const label = clean(x.label, LIMITS.label)
      const text = clean(x.text, LIMITS.text)
      if (!label && !text) continue
      const type = (FINDING_TYPES as readonly string[]).includes(str(x.type)) ? str(x.type) as FindingType : 'note'
      findings.push({ type, label, text, unsure: clean(x.unsure, LIMITS.unsure) })
      if (findings.length >= LIMITS.findings) break
    }
    byPhoto.set(photo, {
      photo,
      kind: kind === 'unreadable' && findings.length ? 'other' : kind,
      date: clean(r.date, LIMITS.date),
      title: clean(r.title, LIMITS.title),
      findings,
    })
  }
  return [...sent].sort((a, b) => a - b).map((n) =>
    byPhoto.get(n) ?? { photo: n, kind: 'unreadable', date: '', title: '', findings: [] }
  )
}
