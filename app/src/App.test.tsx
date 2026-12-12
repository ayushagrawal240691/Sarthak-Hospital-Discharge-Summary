import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

// The test browser can't decode images, so shrinking is faked.
vi.mock('./photo/shrink', () => ({
  shrinkPhoto: vi.fn(async () => ({ blob: new Blob(['x'], { type: 'image/jpeg' }), width: 960, height: 1280 })),
}))
// Sample mode, but without the pauses between steps (unless a test wants them).
const timing = vi.hoisted(() => ({ stepMs: 5 }))
vi.mock('./ai/sampleAi', async (importOriginal) => {
  const real = await importOriginal<typeof import('./ai/sampleAi')>()
  return {
    ...real,
    runSampleAi: (n: number, onStep: (i: number) => void, signal?: AbortSignal) => real.runSampleAi(n, onStep, signal, timing.stepMs),
  }
})

const photo = (name: string) => new File(['img'], name, { type: 'image/jpeg' })

beforeEach(() => {
  timing.stepMs = 5
  URL.createObjectURL = vi.fn(() => 'blob:fake')
  URL.revokeObjectURL = vi.fn()
  window.print = vi.fn()
  // Newer browsers return a Promise from scrollTo; the app must cope (this once crashed it).
  window.scrollTo = vi.fn(() => Promise.resolve()) as unknown as typeof window.scrollTo
})

describe('taking photos', () => {
  it('starts with no photos and Go ahead switched off', () => {
    render(<App />)
    expect(screen.getByRole('button', { name: /take photo/i })).toBeEnabled()
    expect(screen.getByText(/no photos yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /go ahead/i })).toBeDisabled()
  })

  it('adds photos, and deletes one from the large view', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.upload(screen.getByTestId('camera-input'), photo('a.jpg'))
    await user.upload(screen.getByTestId('gallery-input'), [photo('b.jpg'), photo('c.jpg')])
    expect(await screen.findByText(/3 photos/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /photo 2: check/i }))
    const viewer = screen.getByRole('dialog', { name: 'Photo 2' })
    await user.click(within(viewer).getByRole('button', { name: 'Delete' }))
    expect(screen.getByText(/2 photos/)).toBeInTheDocument()
  })
})

describe('making the summary (sample mode)', () => {
  it('confirms, waits, and shows the draft with things to check', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.upload(screen.getByTestId('camera-input'), photo('a.jpg'))
    await user.click(await screen.findByRole('button', { name: /go ahead/i }))
    await user.click(screen.getByRole('button', { name: /yes, go ahead/i }))

    expect(await screen.findByText(/sample mode/i)).toBeInTheDocument()
    expect(screen.getByText(/2 items to check · 2 boxes to fill/)).toBeInTheDocument()
    expect(screen.getAllByText(/check this/i).length).toBe(2)
  })

  it('"Looks right" and editing clear the warnings; printing asks first while some remain', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.upload(screen.getByTestId('camera-input'), photo('a.jpg'))
    await user.click(await screen.findByRole('button', { name: /go ahead/i }))
    await user.click(screen.getByRole('button', { name: /yes, go ahead/i }))
    await screen.findByText(/sample mode/i)

    // Print while things are unchecked: asks first.
    await user.click(screen.getByRole('button', { name: /print/i }))
    expect(screen.getByRole('dialog', { name: /not everything is checked/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(window.print).not.toHaveBeenCalled()

    // Confirm the medicines.
    const meds = screen.getByRole('region', { name: 'Discharge medicines' })
    await user.click(within(meds).getByRole('button', { name: 'Looks right' }))
    expect(screen.getByText(/1 item to check · 2 boxes to fill/)).toBeInTheDocument()

    // Fill in the condition at discharge.
    const condition = screen.getByRole('region', { name: 'Condition at discharge' })
    await user.click(within(condition).getByRole('button', { name: 'Edit' }))
    await user.type(within(condition).getByRole('textbox'), 'Stable, afebrile, walking without help.')
    await user.click(within(condition).getByRole('button', { name: 'Save' }))
    expect(within(condition).getByText(/stable, afebrile/i)).toBeInTheDocument()
    expect(within(condition).getByText('Edited')).toBeInTheDocument()
    expect(screen.getByText(/1 item to check · 1 box to fill/)).toBeInTheDocument()
  })

  it('Cancel goes back to the photos, which are kept', async () => {
    const user = userEvent.setup()
    timing.stepMs = 60_000
    render(<App />)
    await user.upload(screen.getByTestId('camera-input'), photo('a.jpg'))
    await user.click(await screen.findByRole('button', { name: /go ahead/i }))
    await user.click(screen.getByRole('button', { name: /yes, go ahead/i }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText(/1 photo ·/)).toBeInTheDocument()
    expect(screen.queryByText(/sample mode/i)).not.toBeInTheDocument()
    timing.stepMs = 5
  })
})

describe('without AI', () => {
  it('opens an empty form to fill by hand, which survives a reload', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<App />)
    await user.click(screen.getByRole('button', { name: /fill the form by hand/i }))
    expect(screen.queryByText(/sample mode/i)).not.toBeInTheDocument()
    expect(screen.getAllByText(/please fill in/i).length).toBeGreaterThan(0)

    const dx = screen.getByRole('region', { name: 'Final diagnosis' })
    await user.click(within(dx).getByRole('button', { name: 'Edit' }))
    await user.type(within(dx).getByRole('textbox'), 'Acute appendicitis{enter}Anaemia')
    await user.click(within(dx).getByRole('button', { name: 'Save' }))

    unmount()
    render(<App />) // like reloading the page
    const dxAgain = screen.getByRole('region', { name: 'Final diagnosis' })
    expect(within(dxAgain).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Acute appendicitis', 'Anaemia'])
  })

  it('New patient clears everything after asking', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: /fill the form by hand/i }))
    await user.click(screen.getByRole('button', { name: 'New patient' }))
    await user.click(screen.getByRole('button', { name: /clear and start new/i }))
    expect(screen.getByText(/no photos yet/i)).toBeInTheDocument()
    expect(sessionStorage.length).toBe(0)
  })
})
