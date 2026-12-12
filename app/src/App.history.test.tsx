import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { FAKE_STAFF, makeFakeCloud } from './cloud/fakeCloud'
import { saveStaff } from './cloud/staffStore'

vi.mock('./photo/shrink', () => ({
  shrinkPhoto: vi.fn(async () => ({ blob: new Blob(['x'], { type: 'image/jpeg' }), width: 960, height: 1280 })),
}))
vi.mock('./ai/sampleAi', async (importOriginal) => {
  const real = await importOriginal<typeof import('./ai/sampleAi')>()
  return { ...real, runSampleAi: (n: number, onStep: (i: number) => void, signal?: AbortSignal) => real.runSampleAi(n, onStep, signal, 5) }
})

const STAFF = FAKE_STAFF

/** The pretend database, with spies to count calls. */
function fakeCloud() {
  const { api, rows, revoked } = makeFakeCloud()
  const spied = {
    checkCode: vi.fn(api.checkCode),
    saveSummary: vi.fn(api.saveSummary),
    listSummaries: vi.fn(api.listSummaries),
    getSummary: vi.fn(api.getSummary),
    deleteSummary: vi.fn(api.deleteSummary),
  }
  return Object.assign(spied, { rows, revoked })
}

const photo = () => new File(['img'], 'p.jpg', { type: 'image/jpeg' })

async function makeSampleSummary(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(screen.getByTestId('camera-input'), photo())
  await user.click(await screen.findByRole('button', { name: /go ahead/i }))
  await user.click(screen.getByRole('button', { name: /yes, go ahead/i }))
  await screen.findByText(/sample mode/i)
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake')
  URL.revokeObjectURL = vi.fn()
  window.print = vi.fn()
  window.scrollTo = vi.fn(() => Promise.resolve()) as unknown as typeof window.scrollTo
})

describe('staff code', () => {
  it('asks for a code first, refuses a wrong one, remembers the right one', async () => {
    const user = userEvent.setup()
    const cloud = fakeCloud()
    const { unmount } = render(<App cloud={cloud} />)
    expect(screen.getByRole('heading', { name: /enter your staff code/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /take photo/i })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText(/staff code/i), 'WRONG1')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/isn't right/)

    await user.clear(screen.getByLabelText(/staff code/i))
    await user.type(screen.getByLabelText(/staff code/i), 'nurse42')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: /take photo/i })).toBeInTheDocument()
    expect(screen.getByText(/Ward 2 nurse/)).toBeInTheDocument()

    unmount()
    render(<App cloud={cloud} />) // reload: no code needed again
    expect(screen.getByRole('button', { name: /take photo/i })).toBeInTheDocument()
  })

  it('Switch staff asks for a code again', async () => {
    const user = userEvent.setup()
    saveStaff({ code: 'NURSE42', ...STAFF.NURSE42 })
    render(<App cloud={fakeCloud()} />)
    await user.click(screen.getByRole('button', { name: /switch staff/i }))
    expect(screen.getByRole('heading', { name: /enter your staff code/i })).toBeInTheDocument()
  })
})

describe('saving to History', () => {
  it('saves a new summary once, then saves changes to the same one', async () => {
    const user = userEvent.setup()
    saveStaff({ code: 'NURSE42', ...STAFF.NURSE42 })
    const cloud = fakeCloud()
    render(<App cloud={cloud} />)
    await makeSampleSummary(user)

    expect(await screen.findByText('✓ Saved to History', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(cloud.saveSummary).toHaveBeenCalledTimes(1)
    expect(cloud.saveSummary.mock.calls[0][1]).toMatchObject({ id: undefined, source: 'sample', status: 'draft', meta: { patient_name: 'Ramesh Kumar (sample)' } })

    const meds = screen.getByRole('region', { name: 'Discharge medicines' })
    await user.click(within(meds).getByRole('button', { name: 'Looks right' }))
    await waitFor(() => expect(cloud.saveSummary).toHaveBeenCalledTimes(2), { timeout: 3000 })
    expect(cloud.saveSummary.mock.calls[1][1]).toMatchObject({ id: 'id1' })
    expect(cloud.rows).toHaveLength(1)
  })

  it('an untouched hand-filled form is not saved', async () => {
    const user = userEvent.setup()
    saveStaff({ code: 'NURSE42', ...STAFF.NURSE42 })
    const cloud = fakeCloud()
    render(<App cloud={cloud} />)
    await user.click(screen.getByRole('button', { name: /fill the form by hand/i }))
    await new Promise((r) => setTimeout(r, 1500))
    expect(cloud.saveSummary).not.toHaveBeenCalled()
  })

  it('goes back to the code screen if the code was turned off', async () => {
    const user = userEvent.setup()
    saveStaff({ code: 'NURSE42', ...STAFF.NURSE42 })
    const cloud = fakeCloud()
    cloud.revoked.add('NURSE42')
    render(<App cloud={cloud} />)
    await makeSampleSummary(user)
    expect(await screen.findByText(/no longer works/i, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /enter your staff code/i })).toBeInTheDocument()
  })
})

describe('History screen', () => {
  it('lists summaries with who made them; opening one does not re-save it; printing marks it printed', async () => {
    const user = userEvent.setup()
    saveStaff({ code: 'NURSE42', ...STAFF.NURSE42 })
    const cloud = fakeCloud()
    render(<App cloud={cloud} />)
    await makeSampleSummary(user)
    await screen.findByText('✓ Saved to History', {}, { timeout: 3000 })

    await user.click(screen.getByRole('button', { name: 'History' }))
    const card = (await screen.findByRole('button', { name: /open summary for ramesh kumar/i })).closest('li')!
    expect(within(card).getByText(/Made by Ward 2 nurse ··42/)).toBeInTheDocument()
    expect(within(card).getByText('Draft')).toBeInTheDocument()
    expect(within(card).getByText('Sample')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: /delete/i })).not.toBeInTheDocument() // not an admin

    const saves = cloud.saveSummary.mock.calls.length
    await user.click(within(card).getByRole('button', { name: /open summary/i }))
    expect(await screen.findByRole("heading", { name: /draft discharge summary/i })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 1500))
    expect(cloud.saveSummary.mock.calls.length).toBe(saves)

    await user.click(screen.getByRole('button', { name: /print/i }))
    await user.click(screen.getByRole('button', { name: /print anyway/i }))
    expect(window.print).toHaveBeenCalled()
    await waitFor(() => expect(cloud.rows[0].status).toBe('printed'), { timeout: 3000 })
  })

  it('searches, and an admin can delete', async () => {
    const user = userEvent.setup()
    saveStaff({ code: 'ADMIN99', ...STAFF.ADMIN99 })
    const cloud = fakeCloud()
    const meta = (name: string, uhid: string) => ({ patient_name: name, uhid, admitted_on: '', discharged_on: '', diagnosis: '' })
    await cloud.saveSummary('NURSE42', { summary: {}, meta: meta('Asha Devi', 'SH-1'), status: 'printed', source: 'ai' })
    await cloud.saveSummary('NURSE42', { summary: {}, meta: meta('Ravi', 'SH-2'), status: 'draft', source: 'manual' })
    render(<App cloud={cloud} />)
    await user.click(screen.getByRole('button', { name: 'History' }))
    expect(await screen.findByText('Ravi')).toBeInTheDocument()
    expect(screen.getByText('Asha Devi')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(/search/i), 'sh-1')
    await waitFor(() => expect(screen.queryByText('Ravi')).not.toBeInTheDocument())
    expect(screen.getByText('Asha Devi')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /delete summary for asha devi/i }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('Asha Devi')).not.toBeInTheDocument())
    expect(cloud.rows.map((r) => r.patient_name)).toEqual(['Ravi'])
  })
})
