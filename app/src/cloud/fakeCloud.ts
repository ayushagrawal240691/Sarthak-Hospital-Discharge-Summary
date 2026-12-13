// A pretend database that behaves like supabase/schema.sql, kept in memory.
// Used by tests, and on your own computer with `npm run dev` + `?fakecloud` in the address
// (codes NURSE42 and ADMIN99). It is never part of the live app.
import { AiError, type Page, type Reader } from '../ai/readApi'
import type { Writer } from '../ai/writeApi'
import { sampleSummaryRaw } from '../summary/config'
import { CloudError, type Api, type HistoryItem } from './api'

export const FAKE_STAFF: Record<string, { label: string; hint: string; isAdmin: boolean }> = {
  NURSE42: { label: 'Ward 2 nurse', hint: '42', isAdmin: false },
  ADMIN99: { label: 'Dr in charge', hint: '99', isAdmin: true },
}

type Row = HistoryItem & { summary: unknown }

export function makeFakeCloud() {
  const rows: Row[] = []
  const revoked = new Set<string>()
  let n = 0
  const who = (code: string) => {
    const s = FAKE_STAFF[code.trim().toUpperCase()]
    if (!s || revoked.has(code.trim().toUpperCase())) throw new CloudError('wrong_code')
    return s
  }

  const api: Api = {
    async checkCode(code) {
      return who(code)
    },
    async saveSummary(code, s) {
      const staff = who(code)
      const now = new Date().toISOString()
      let row = rows.find((r) => r.id === s.id)
      if (s.id && !row) throw new CloudError('not_found')
      if (!row) {
        row = {
          id: `id${++n}`, created_at: now, updated_at: now, status: s.status, source: s.source, summary: structuredClone(s.summary),
          created_by_label: staff.label, created_by_hint: staff.hint, updated_by_label: staff.label, ...s.meta,
        }
        rows.unshift(row)
      } else {
        Object.assign(row, s.meta, {
          summary: structuredClone(s.summary), updated_at: now, updated_by_label: staff.label,
          status: row.status === 'printed' || s.status === 'printed' ? 'printed' : 'draft',
        })
      }
      return { id: row.id, status: row.status }
    },
    async listSummaries(code, search = '', limit = 30, offset = 0) {
      who(code)
      const q = search.trim().toLowerCase()
      return rows
        .filter((r) => !q || r.patient_name.toLowerCase().includes(q) || r.uhid.toLowerCase().includes(q))
        .slice(offset, offset + limit)
        .map((r) => {
          const item: Partial<Row> = { ...r }
          delete item.summary
          return item as HistoryItem
        })
    },
    async getSummary(code, id) {
      who(code)
      const r = rows.find((x) => x.id === id)
      if (!r) throw new CloudError('not_found')
      return { id: r.id, status: r.status, source: r.source, summary: structuredClone(r.summary) }
    },
    async deleteSummary(code, id) {
      if (!who(code).isAdmin) throw new CloudError('not_admin')
      const i = rows.findIndex((r) => r.id === id)
      if (i < 0) throw new CloudError('not_found')
      rows.splice(i, 1)
    },
  }

  // Pretend AI reading: a made-up prescription for photo 1, a made-up lab report for the rest.
  const reader: Reader = {
    async readPhotos(code, photos, signal) {
      try {
        who(code)
      } catch {
        throw new AiError('wrong_code')
      }
      await new Promise((r) => setTimeout(r, 400))
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      return photos.map(({ n }): Page => n === 1
        ? {
            photo: n, kind: 'prescription', date: '12/03/2026', title: 'Discharge prescription (sample)',
            findings: [
              { type: 'patient', label: 'Patient', text: 'Ramesh Kumar (sample)', unsure: '' },
              { type: 'discharge_medicine', label: 'Tab Tamsulosin 0.4 mg', text: '0-0-1 x 7 days', unsure: 'handwritten, duration unclear' },
            ],
          }
        : {
            photo: n, kind: 'lab_report', date: '10/03/2026', title: 'Renal function test (sample)',
            findings: [{ type: 'investigation', label: 'S. Creatinine', text: '1.1 mg/dL', unsure: '' }],
          })
    },
  }

  // Pretend AI writing: the made-up sample patient, whatever was read.
  const writer: Writer = {
    async writeSummary(code, _sections, pages, signal) {
      try {
        who(code)
      } catch {
        throw new AiError('wrong_code')
      }
      if (!pages.length) throw new AiError('bad_input')
      await new Promise((r) => setTimeout(r, 400))
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      return structuredClone(sampleSummaryRaw)
    },
  }

  return { api, rows, revoked, reader, writer }
}
