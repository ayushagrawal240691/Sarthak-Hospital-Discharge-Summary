import { assert, assertEquals, assertStringIncludes } from 'jsr:@std/assert@1'
import { PAGES, SECTIONS } from './fixtures_test_data.ts'
import { buildMessages, dateKey, parseSections, parseWriteRequest, summarySchema, tidySummary } from './write.ts'


Deno.test('accepts a good request', () => {
  const req = parseWriteRequest({ code: 'NURSE42', sections: SECTIONS, pages: PAGES })
  assert(req)
  assertEquals(req.sections.length, 4)
  assertEquals(req.pages.map((p) => p.photo), [1, 2])
})

Deno.test('refuses bad sections', () => {
  for (const bad of [
    [],
    [{ id: 'x y', title: 'Bad id', kind: 'list' }],
    [{ id: 'a', title: 'A', kind: 'list' }, { id: 'a', title: 'Again', kind: 'list' }],
    [{ id: 'a', title: 'A', kind: 'poem' }],
    [{ id: 'a', title: 'A', kind: 'fields' }],
    [{ id: 'a', title: 'A', kind: 'table', columns: [] }],
    [{ id: 'a', title: '', kind: 'list' }],
  ]) {
    assertEquals(parseSections(bad), null, JSON.stringify(bad))
  }
})

Deno.test('refuses a request with nothing to write from, or bad pages', () => {
  const empty = [{ photo: 1, kind: 'unreadable', date: '', title: '', findings: [] }]
  assertEquals(parseWriteRequest({ code: 'NURSE42', sections: SECTIONS, pages: empty }), null)
  assertEquals(parseWriteRequest({ code: 'NURSE42', sections: SECTIONS, pages: [] }), null)
  assertEquals(parseWriteRequest({ code: 'NURSE42', sections: SECTIONS, pages: [PAGES[0], PAGES[0]] }), null)
  assertEquals(parseWriteRequest({ code: '', sections: SECTIONS, pages: PAGES }), null)
})

Deno.test('the answer shape follows the template exactly', () => {
  const schema = summarySchema(parseSections(SECTIONS)!) as { required: string[]; properties: Record<string, { properties: Record<string, unknown> }> }
  assertEquals(schema.required, ['patient', 'diagnosis', 'course', 'investigations'])
  const fields = schema.properties.patient.properties.fields as { required: string[] }
  assertEquals(fields.required, ['name', 'ageSex'])
  const rows = schema.properties.investigations.properties.rows as { items: { properties: { cells: { required: string[] } } } }
  assertEquals(rows.items.properties.cells.required, ['test', 'result', 'date'])
})

Deno.test('the message lists the sections and every reading, with doubts', () => {
  const req = parseWriteRequest({ code: 'NURSE42', sections: SECTIONS, pages: PAGES })!
  const [system, user] = buildMessages(req)
  assertStringIncludes(String(system.content), 'Never invent')
  const text = String(user.content)
  assertStringIncludes(text, '"investigations": Key investigations (table; columns: test = Test; result = Result; date = Date)')
  assertStringIncludes(text, 'Photo 1 (prescription, dated 05/12/2026, "Discharge prescription"):')
  assertStringIncludes(text, '- [discharge_medicine] Tab Pan 40: 1-0-0 x 15 days')
  assertStringIncludes(text, '(unsure: last digit faint)')
})

Deno.test('tidies the answer into the template shape', () => {
  const sections = parseSections(SECTIONS)!
  const raw = {
    patient: { fields: { name: { text: '  Sample Patient ', unsure: '', from: [1, 9, 1] }, extra: { text: 'dropped' } } },
    diagnosis: { items: [{ text: 'Right ureteric calculus', unsure: '', from: [2] }, { text: '', unsure: '', from: [] }] },
    course: { items: ['Plain string is fine'] },
    investigations: {
      rows: [
        { cells: { test: 'S. Creatinine', result: '1.1', date: '05/12/2026', extra: 'x' }, unsure: '', from: [2] },
        { cells: { test: 'USG KUB', result: 'Calculus 8 mm', date: '' }, unsure: '', from: [] },
        { cells: { test: 'S. Creatinine', result: '1.4', date: '03/12/2026' }, unsure: 'faint', from: [2] },
        { cells: { test: '', result: '', date: '' }, unsure: '', from: [] },
      ],
    },
    unknownSection: { items: [{ text: 'dropped' }] },
  }
  const out = tidySummary(raw, sections, [1, 2])
  assertEquals(Object.keys(out), ['patient', 'diagnosis', 'course', 'investigations'])
  assertEquals(out.patient.fields, { name: { text: 'Sample Patient', from: [1] }, ageSex: { text: '' } })
  assertEquals(out.diagnosis.items, [{ text: 'Right ureteric calculus', from: [2] }])
  assertEquals(out.course.items, [{ text: 'Plain string is fine' }])
  // Oldest first, undated last; the empty row is dropped.
  assertEquals(out.investigations.rows!.map((r) => r.cells.result), ['1.4', '1.1', 'Calculus 8 mm'])
  assertEquals(out.investigations.rows![0], { cells: { test: 'S. Creatinine', result: '1.4', date: '03/12/2026' }, unsure: 'faint', from: [2] })
})

Deno.test('a broken answer gives an empty summary, not an error', () => {
  const out = tidySummary('nonsense', parseSections(SECTIONS)!, [1])
  assertEquals(out.diagnosis, { items: [] })
  assertEquals(out.investigations, { rows: [] })
})

Deno.test('reads Indian dates', () => {
  assertEquals(dateKey('05/12/2026'), 20261205)
  assertEquals(dateKey('5-1-26'), 20260105)
  assertEquals(dateKey('31.12.2025 10 am'), 20251231)
  assertEquals(dateKey('13/13/2026'), null)
  assertEquals(dateKey('Dec 2026'), null)
})
