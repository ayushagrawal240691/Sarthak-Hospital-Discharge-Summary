import { assertEquals, assert } from 'jsr:@std/assert@1'
import { parseJsonAnswer } from '../_shared/ai.ts'
import { buildMessages, parseRequest, tidyPages } from './read.ts'

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

Deno.test('accepts a good request', () => {
  const r = parseRequest({ code: ' NURSE42 ', photos: [{ n: 1, image: IMG }, { n: 2, image: IMG }] })
  assertEquals(r?.code, 'NURSE42')
  assertEquals(r?.photos.map((p) => p.n), [1, 2])
})

Deno.test('refuses bad requests', () => {
  const bad = [
    null,
    'text',
    { photos: [{ n: 1, image: IMG }] }, // no code
    { code: 'X', photos: [] }, // no photos
    { code: 'X', photos: [1, 2, 3, 4].map((n) => ({ n, image: IMG })) }, // more than 3
    { code: 'X', photos: [{ n: 1, image: IMG }, { n: 1, image: IMG }] }, // same number twice
    { code: 'X', photos: [{ n: 0, image: IMG }] },
    { code: 'X', photos: [{ n: 1.5, image: IMG }] },
    { code: 'X', photos: [{ n: 1, image: 'https://example.com/a.jpg' }] }, // only photos sent inline
    { code: 'X', photos: [{ n: 1, image: 'data:text/html;base64,PGI+' }] },
    { code: 'X', photos: [{ n: 1, image: 'data:image/jpeg;base64,' + 'A'.repeat(2_000_001) }] },
  ]
  for (const b of bad) assertEquals(parseRequest(b), null, JSON.stringify(b)?.slice(0, 80))
})

Deno.test('labels every photo with its number for the AI', () => {
  const [system, user] = buildMessages([{ n: 4, image: IMG }, { n: 5, image: IMG }])
  assert(typeof system.content === 'string' && system.content.includes('Never guess'))
  assert(Array.isArray(user.content))
  const texts = user.content.filter((c) => c.type === 'text').map((c) => (c as { text: string }).text)
  assert(texts.includes('Photo 4:') && texts.includes('Photo 5:'))
  assertEquals(user.content.filter((c) => c.type === 'image_url').length, 2)
})

Deno.test('tidies the answer: sent photos only, each once, in order; skipped ones unreadable', () => {
  const pages = tidyPages({
    pages: [
      { photo: 3, kind: 'lab_report', date: ' 05/03/2026 ', title: 'CBC', findings: [
        { type: 'investigation', label: 'Hb', text: '11.2  g/dL', unsure: '' },
        { type: 'made_up_type', label: 'Odd', text: 'x', unsure: '' },
        { type: 'note', label: '', text: '', unsure: '' },
      ] },
      { photo: 3, kind: 'other', date: '', title: 'duplicate', findings: [] },
      { photo: 9, kind: 'other', date: '', title: 'not sent', findings: [] },
      { photo: 1, kind: 'weird', date: '', title: 'Rx', findings: [] },
    ],
  }, [1, 2, 3])
  assertEquals(pages.map((p) => p.photo), [1, 2, 3])
  assertEquals(pages[0].kind, 'other')
  assertEquals(pages[1], { photo: 2, kind: 'unreadable', date: '', title: '', findings: [] })
  assertEquals(pages[2].date, '05/03/2026')
  assertEquals(pages[2].title, 'CBC')
  assertEquals(pages[2].findings, [
    { type: 'investigation', label: 'Hb', text: '11.2 g/dL', unsure: '' },
    { type: 'note', label: 'Odd', text: 'x', unsure: '' },
  ])
})

Deno.test('caps long text and too many findings', () => {
  const findings = Array.from({ length: 200 }, (_, i) => ({ type: 'note', label: `L${i}`, text: 'y'.repeat(900), unsure: 'z'.repeat(400) }))
  const [page] = tidyPages({ pages: [{ photo: 1, kind: 'other', date: '', title: 't'.repeat(500), findings }] }, [1])
  assertEquals(page.findings.length, 80)
  assertEquals(page.findings[0].text.length, 500)
  assertEquals(page.findings[0].unsure.length, 160)
  assertEquals(page.title.length, 120)
})

Deno.test('survives a nonsense answer', () => {
  assertEquals(tidyPages(null, [1]).length, 1)
  assertEquals(tidyPages({ pages: 'no' }, [2])[0].kind, 'unreadable')
})

Deno.test('reads JSON even with thinking text or extra words around it', () => {
  assertEquals(parseJsonAnswer('<think>hmm {not this}</think>\n```json\n{"pages":[]}\n```'), { pages: [] })
})
