import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { AiError, type Page, type Reader } from './ai/readApi'
import type { Writer } from './ai/writeApi'
import { FAKE_STAFF, makeFakeCloud } from './cloud/fakeCloud'
import { saveStaff } from './cloud/staffStore'
import { template } from './summary/config'

vi.mock('./photo/shrink', () => ({
  shrinkPhoto: vi.fn(async () => ({ blob: new Blob(['x'], { type: 'image/jpeg' }), width: 960, height: 1280 })),
}))

const photo = () => new File(['img'], 'p.jpg', { type: 'image/jpeg' })

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake')
  URL.revokeObjectURL = vi.fn()
  window.scrollTo = vi.fn(() => Promise.resolve()) as unknown as typeof window.scrollTo
  saveStaff({ code: 'NURSE42', ...FAKE_STAFF.NURSE42 })
})

async function goAhead(user: ReturnType<typeof userEvent.setup>, count: number) {
  await user.upload(screen.getByTestId('gallery-input'), Array.from({ length: count }, photo))
  await user.click(await screen.findByRole('button', { name: /go ahead/i }))
  await user.click(screen.getByRole('button', { name: /yes, go ahead/i }))
}

function fakes() {
  const fake = makeFakeCloud()
  return {
    fake,
    reader: { readPhotos: vi.fn(fake.reader.readPhotos) },
    writer: { writeSummary: vi.fn(fake.writer.writeSummary) },
  }
}

describe('AI reading and writing (steps 5 and 6)', () => {
  it('reads each photo, writes the draft from what was read, and opens it', async () => {
    const user = userEvent.setup()
    const { fake, reader, writer } = fakes()
    const { unmount } = render(<App cloud={fake.api} reader={reader} writer={writer} />)
    await goAhead(user, 4)

    expect(await screen.findByRole('heading', { name: 'Draft discharge summary' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByText(/sample mode/i)).not.toBeInTheDocument()
    expect(screen.getAllByText(/Left lower ureteric calculus/).length).toBeGreaterThan(0)

    expect(reader.readPhotos).toHaveBeenCalledTimes(4) // one request per photo
    expect(reader.readPhotos.mock.calls[0][0]).toBe('NURSE42')
    expect(reader.readPhotos.mock.calls.map((c) => c[1].map((p) => p.n))).toEqual([[1], [2], [3], [4]])
    expect(reader.readPhotos.mock.calls[0][1][0].image).toMatch(/^data:image\/jpeg;base64,/)

    expect(writer.writeSummary).toHaveBeenCalledTimes(1)
    const [code, sections, pages] = writer.writeSummary.mock.calls[0]
    expect(code).toBe('NURSE42')
    expect(sections).toEqual(template.sections)
    expect((pages as Page[]).map((p) => p.photo)).toEqual([1, 2, 3, 4])
    expect((pages as Page[])[0].findings[1].unsure).toMatch(/duration unclear/)

    unmount()
    render(<App cloud={fake.api} reader={reader} writer={writer} />) // reload: draft still there, no new AI use
    expect(screen.getByRole('heading', { name: 'Draft discharge summary' })).toBeInTheDocument()
    expect(reader.readPhotos).toHaveBeenCalledTimes(4)
    expect(writer.writeSummary).toHaveBeenCalledTimes(1)
  })

  it('if writing fails, keeps what was read and can try writing again without reading again', async () => {
    const user = userEvent.setup()
    const { fake, reader } = fakes()
    let fail = true
    const writer = {
      writeSummary: vi.fn(async (...args: Parameters<Writer['writeSummary']>) => {
        if (fail) throw new AiError('ai_slow')
        return fake.writer.writeSummary(...args)
      }),
    }
    render(<App cloud={fake.api} reader={reader} writer={writer} />)
    await goAhead(user, 2)

    expect(await screen.findByRole('heading', { name: 'What the AI read' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/took too long/i)
    const first = screen.getByRole('region', { name: /photo 1: prescription/i })
    expect(within(first).getByText(/Tab Tamsulosin/)).toBeInTheDocument()

    fail = false
    await user.click(screen.getByRole('button', { name: /try writing again/i }))
    expect(await screen.findByRole('heading', { name: 'Draft discharge summary' }, { timeout: 5000 })).toBeInTheDocument()
    expect(writer.writeSummary).toHaveBeenCalledTimes(2)
    expect(reader.readPhotos).toHaveBeenCalledTimes(2) // the photos weren't read again
  })

  it('if nothing could be read, says so and does not try to write', async () => {
    const user = userEvent.setup()
    const { fake, writer } = fakes()
    const reader: Reader = {
      readPhotos: async (_c, items) => items.map(({ n }) => ({ photo: n, kind: 'unreadable', date: '', title: '', findings: [] })),
    }
    render(<App cloud={fake.api} reader={reader} writer={writer} />)
    await goAhead(user, 1)
    expect(await screen.findByText(/couldn't find anything to use/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /try writing again/i })).not.toBeInTheDocument()
    expect(writer.writeSummary).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /fill the form by hand/i }))
    expect(screen.getByRole('heading', { name: 'Discharge summary' })).toBeInTheDocument()
  })

  it('if reading fails, shows a clear message and keeps the photos', async () => {
    const user = userEvent.setup()
    const { fake, writer } = fakes()
    const reader: Reader = { readPhotos: async () => { throw new AiError('daily_limit') } }
    render(<App cloud={fake.api} reader={reader} writer={writer} />)
    await goAhead(user, 2)
    expect(await screen.findByText(/limit for the hospital is used up/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /take photo/i })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /photo \d: check/i })).toHaveLength(2)
  })

  it('a code that stopped working goes back to the code screen', async () => {
    const user = userEvent.setup()
    const { fake, reader, writer } = fakes()
    fake.revoked.add('NURSE42')
    render(<App cloud={fake.api} reader={reader} writer={writer} />)
    await goAhead(user, 1)
    expect(await screen.findByRole('heading', { name: /enter your staff code/i })).toBeInTheDocument()
    expect(screen.getByText(/no longer works/i)).toBeInTheDocument()
  })

  it('without a connection it still uses sample mode', async () => {
    const user = userEvent.setup()
    render(<App cloud={null} reader={null} writer={null} />)
    await goAhead(user, 1)
    expect(await screen.findByText(/sample mode/i, {}, { timeout: 5000 })).toBeInTheDocument()
  })
})
