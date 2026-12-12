import { describe, expect, it } from 'vitest'
import { sampleSummaryRaw, template } from './config'
import {
  MAX_TEXT,
  emptySummary,
  findIssues,
  isAbnormalRemark,
  isSectionEmpty,
  isSummaryEmpty,
  markChecked,
  normalizeSummary,
  sectionSources,
  summaryMeta,
  textAt,
} from './summary'
import type { Template } from './types'

describe('template', () => {
  it('has unique section ids and the pieces each kind needs', () => {
    const ids = template.sections.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of template.sections) {
      if (s.kind === 'fields') expect(s.fields?.length).toBeGreaterThan(0)
      if (s.kind === 'table') expect(s.columns?.length).toBeGreaterThan(0)
    }
  })
})

describe('emptySummary', () => {
  it('makes every section empty, in the right shape', () => {
    const s = emptySummary(template)
    for (const def of template.sections) expect(isSectionEmpty(def, s[def.id])).toBe(true)
    expect(Object.keys(s.patient.fields!)).toContain('name')
    expect(s.course.items).toEqual([{ text: '' }])
    expect(s.medicines.rows).toEqual([])
  })

  it('reports every required box as missing', () => {
    const { missing, unsure } = findIssues(template, emptySummary(template))
    expect(unsure).toEqual([])
    expect(missing.map((m) => m.label)).toEqual(
      expect.arrayContaining(['Patient', 'Discharged', 'Final diagnosis', 'Condition at discharge', 'Discharge medicines']),
    )
  })
})

describe('normalizeSummary', () => {
  const t: Template = {
    title: 'T',
    signatures: [],
    footer: '',
    history: { patient_name: 'p.name', uhid: 'p.name', admitted_on: 'p.name', discharged_on: 'p.name', diagnosis: 'dx' },
    sections: [
      { id: 'p', title: 'P', kind: 'fields', fields: [{ id: 'name', label: 'Name', required: true }] },
      { id: 'dx', title: 'Dx', kind: 'list' },
      { id: 'course', title: 'Course', kind: 'text' },
      { id: 'meds', title: 'Meds', kind: 'table', columns: [{ id: 'medicine', label: 'Medicine' }, { id: 'dose', label: 'Dose' }] },
    ],
  }

  it('turns garbage into an empty summary instead of crashing', () => {
    for (const bad of [null, 42, 'text', [], { p: 'x', dx: { items: 'no' }, meds: { rows: [null, 5] } }]) {
      expect(normalizeSummary(t, bad)).toEqual(emptySummary(t))
    }
  })

  it('drops unknown sections, fields and columns, and trims text', () => {
    const s = normalizeSummary(t, {
      hacked: { items: [{ text: 'x' }] },
      p: { fields: { name: { text: '  Asha  ' }, extra: { text: 'drop me' } } },
      meds: { rows: [{ cells: { medicine: 'Tab A', dose: '5 mg', price: '₹10' } }] },
    })
    expect(s).not.toHaveProperty('hacked')
    expect(s.p.fields).toEqual({ name: { text: 'Asha' } })
    expect(s.meds.rows).toEqual([{ cells: { medicine: 'Tab A', dose: '5 mg' } }])
  })

  it('caps very long text and keeps only sensible photo numbers', () => {
    const s = normalizeSummary(t, { dx: { items: [{ text: 'a'.repeat(5000), from: [3, 3, 1, -2, 1.5, 'x', 500] }] } })
    expect(s.dx.items![0].text.length).toBe(MAX_TEXT)
    expect(s.dx.items![0].from).toEqual([1, 3])
  })

  it('drops empty list items and empty table rows', () => {
    const s = normalizeSummary(t, { dx: { items: [{ text: ' ' }, 'Fever'] }, meds: { rows: [{ cells: { medicine: '' } }] } })
    expect(s.dx.items).toEqual([{ text: 'Fever' }])
    expect(s.meds.rows).toEqual([])
  })

  it('joins extra paragraphs of a text section into one', () => {
    const s = normalizeSummary(t, { course: { items: [{ text: 'Admitted.' }, { text: 'Operated.' }] } })
    expect(s.course.items).toEqual([{ text: 'Admitted. Operated.' }])
  })

  it('keeps "not sure" notes', () => {
    const s = normalizeSummary(t, { meds: { rows: [{ cells: { medicine: 'Tab B' }, unsure: 'Dose unclear' }] } })
    expect(s.meds.rows![0].unsure).toBe('Dose unclear')
  })
})

describe('the made-up sample patient', () => {
  const s = normalizeSummary(template, sampleSummaryRaw)

  it('fills the template', () => {
    expect(s.patient.fields!.name.text).toContain('sample')
    expect(s.medicines.rows!.length).toBeGreaterThan(0)
  })

  it('shows what to check and what to fill', () => {
    const { unsure, missing } = findIssues(template, s)
    expect(unsure.map((u) => u.label)).toEqual(['Tab Tamsulosin', 'Advice'])
    expect(missing.map((m) => m.label)).toEqual(['Discharged', 'Condition at discharge'])
  })
})

describe('section helpers', () => {
  it('lists the photos a section came from', () => {
    expect(sectionSources({ items: [{ text: 'a', from: [5, 1] }, { text: 'b', from: [1] }] })).toEqual([1, 5])
    expect(sectionSources({ rows: [{ cells: {}, from: [2] }] })).toEqual([2])
  })

  it('"Looks right" clears the not-sure notes and keeps the text', () => {
    const data = markChecked({ items: [{ text: 'a', unsure: 'why' }], rows: [{ cells: { x: '1' }, unsure: 'hm' }] })
    expect(data.items).toEqual([{ text: 'a' }])
    expect(data.rows).toEqual([{ cells: { x: '1' } }])
  })

  it('spots abnormal remarks', () => {
    expect(isAbnormalRemark('High')).toBe(true)
    expect(isAbnormalRemark(' abnormal')).toBe(true)
    expect(isAbnormalRemark('Normal')).toBe(false)
    expect(isAbnormalRemark('Highway')).toBe(false)
  })
})

describe('History details', () => {
  it('come from the boxes named in the template', () => {
    const s = normalizeSummary(template, sampleSummaryRaw)
    expect(summaryMeta(template, s)).toEqual({
      patient_name: 'Ramesh Kumar (sample)',
      uhid: 'SH-000123 / IP-4567',
      admitted_on: '07/12/2026',
      discharged_on: '',
      diagnosis: 'Left lower ureteric calculus (9 mm) with mild left hydronephrosis; Urinary tract infection',
    })
  })

  it('handle missing sections and tables', () => {
    const s = normalizeSummary(template, sampleSummaryRaw)
    expect(textAt(template, s, 'nothere.name')).toBe('')
    expect(textAt(template, s, 'medicines')).toMatch(/^Tab Cefixime; Tab Tamsulosin/)
  })

  it('every template path points to a real section', () => {
    for (const path of Object.values(template.history)) {
      const [sec, field] = path.split('.')
      const def = template.sections.find((d) => d.id === sec)
      expect(def, path).toBeTruthy()
      if (field) expect(def?.fields?.some((f) => f.id === field), path).toBe(true)
    }
  })

  it('an untouched form counts as empty', () => {
    expect(isSummaryEmpty(template, emptySummary(template))).toBe(true)
    expect(isSummaryEmpty(template, normalizeSummary(template, sampleSummaryRaw))).toBe(false)
  })
})
