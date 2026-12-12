import { describe, expect, it } from 'vitest'
import { CloudError, makeApi, type RpcClient } from './api'
import { loadStaff, saveStaff } from './staffStore'

const client = (reply: { data?: unknown; error?: { message: string } | null } | (() => never)): RpcClient & { calls: unknown[][] } => {
  const calls: unknown[][] = []
  return {
    calls,
    rpc(fn, args) {
      calls.push([fn, args])
      if (typeof reply === 'function') return Promise.reject(new Error('down'))
      return Promise.resolve({ data: reply.data ?? null, error: reply.error ?? null })
    },
  }
}

describe('database calls', () => {
  it('checks a code and sends it as p_code', async () => {
    const c = client({ data: { ok: true, label: 'Ward 2 nurse', hint: '42', is_admin: false } })
    expect(await makeApi(c).checkCode('nurse42')).toEqual({ label: 'Ward 2 nurse', hint: '42', isAdmin: false })
    expect(c.calls).toEqual([['check_staff_code', { p_code: 'nurse42' }]])
  })

  it('turns database answers into friendly messages', async () => {
    for (const [error, text] of [
      ['wrong_code', /isn't right/],
      ['too_many_attempts', /wait 15 minutes/],
      ['not_admin', /admin/],
      ['something_new', /went wrong/],
    ] as const) {
      const p = makeApi(client({ data: { error } })).checkCode('x')
      await expect(p).rejects.toBeInstanceOf(CloudError)
      await expect(p).rejects.toThrow(text)
    }
  })

  it('says "no internet" when the request fails', async () => {
    await expect(makeApi(client(() => { throw new Error() })).listSummaries('x')).rejects.toMatchObject({ code: 'offline' })
    await expect(makeApi(client({ error: { message: 'TypeError: Failed to fetch' } })).listSummaries('x')).rejects.toMatchObject({ code: 'offline' })
    await expect(makeApi(client({ error: { message: 'boom' } })).listSummaries('x')).rejects.toMatchObject({ code: 'unknown' })
  })

  it('sends a new summary with no id', async () => {
    const c = client({ data: { id: 'n1', status: 'draft' } })
    const meta = { patient_name: 'A', uhid: '', admitted_on: '', discharged_on: '', diagnosis: '' }
    await makeApi(c).saveSummary('C0DE00', { summary: {}, meta, status: 'draft', source: 'ai' })
    expect(c.calls[0]).toEqual(['save_summary', { p_code: 'C0DE00', p_id: null, p_summary: {}, p_meta: meta, p_status: 'draft', p_source: 'ai' }])
  })
})

describe('staff code remembered on the phone', () => {
  it('comes back after a reload and is gone after Switch staff', () => {
    saveStaff({ code: 'NURSE42', label: 'Ward 2 nurse', hint: '42', isAdmin: false })
    expect(loadStaff()).toEqual({ code: 'NURSE42', label: 'Ward 2 nurse', hint: '42', isAdmin: false })
    saveStaff(null)
    expect(loadStaff()).toBeNull()
  })

  it('ignores broken saved data', () => {
    localStorage.setItem('sarthak-discharge:staff', '{"code": 5}')
    expect(loadStaff()).toBeNull()
  })
})
