// @vitest-environment node
/// <reference types="node" />
// Runs supabase/schema.sql in a real (in-memory) Postgres and checks the locks and code checks,
// pretending to be the app (role "anon", like Supabase's public key).
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { beforeAll, describe, expect, it } from 'vitest'

const schemaSql = readFileSync(new URL('../../../supabase/schema.sql', import.meta.url), 'utf8')

let db: PGlite

// Call something the way the app would: as "anon", from an internet address.
async function asApp<T = Record<string, unknown>>(sql: string, params: unknown[] = [], ip = '10.0.0.1'): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.headers', $1, true)`, [JSON.stringify({ 'x-forwarded-for': `${ip}, 172.16.0.1` })])
    await tx.exec('set local role anon')
    const r = await tx.query<{ r: T }>(sql, params)
    return r.rows[0]?.r as T
  })
}

// Run something as the project owner (like you in the SQL Editor).
async function asOwner(sql: string, params: unknown[] = []) {
  return (await db.query<{ r: unknown }>(sql, params)).rows[0]?.r
}

const summary = (name: string) => ({ patient: { fields: { name: { text: name } } } })
const meta = (name: string, uhid = '') => ({ patient_name: name, uhid, admitted_on: '07/12/2026', discharged_on: '', diagnosis: 'Ureteric calculus' })

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } })
  // What a fresh Supabase project already has: the app roles, and default rights on new tables
  // and functions (which schema.sql must take away again).
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    grant usage on schema public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `)
  await db.exec(schemaSql)
  await asOwner(`select add_staff_code('Ward 2 nurse', 'nurse42') as r`)
  await asOwner(`select add_staff_code('Dr in charge', 'ADMIN99', true) as r`)
}, 60_000)

describe('staff codes (SQL Editor)', () => {
  it('rejects bad codes and duplicates', async () => {
    await expect(asOwner(`select add_staff_code('X', 'abc') as r`)).rejects.toThrow(/6 to 20/)
    await expect(asOwner(`select add_staff_code('X', 'has space 1') as r`)).rejects.toThrow(/6 to 20/)
    await expect(asOwner(`select add_staff_code('', 'GOOD123') as r`)).rejects.toThrow(/label/)
    await expect(asOwner(`select add_staff_code('Copy', 'NURSE42') as r`)).rejects.toThrow(/already in use/)
  })

  it('never stores the code itself', async () => {
    const rows = (await db.query<{ code_hash: string; code_hint: string }>(`select code_hash, code_hint from staff_codes`)).rows
    expect(rows.every((r) => r.code_hash.length === 64 && !/nurse42/i.test(r.code_hash))).toBe(true)
    expect(rows.map((r) => r.code_hint).sort()).toEqual(['42', '99'])
  })

  it('the app cannot add codes', async () => {
    await expect(asApp(`select add_staff_code('Hacker', 'HACK1234') as r`)).rejects.toThrow(/permission denied/)
  })
})

describe('checking a code', () => {
  it('accepts the right code, ignoring case and spaces', async () => {
    expect(await asApp(`select check_staff_code($1) as r`, ['  Nurse42 '])).toEqual({ ok: true, label: 'Ward 2 nurse', hint: '42', is_admin: false })
  })

  it('refuses a wrong code', async () => {
    expect(await asApp(`select check_staff_code('NOPE00') as r`, [], '10.9.9.9')).toEqual({ error: 'wrong_code' })
  })

  it('refuses a code that was turned off, and accepts it when turned back on', async () => {
    await asOwner(`select add_staff_code('Left job', 'GONE1234') as r`)
    await asOwner(`select set_staff_code_active('Left job', false) as r`)
    expect(await asApp(`select check_staff_code('GONE1234') as r`, [], '10.8.8.8')).toEqual({ error: 'wrong_code' })
    await asOwner(`select set_staff_code_active('Left job', true) as r`)
    expect(await asApp(`select check_staff_code('GONE1234') as r`, [], '10.8.8.8')).toMatchObject({ ok: true })
  })

  it('after 10 wrong tries from one address, refuses even the right code from there', async () => {
    const ip = '10.6.6.6'
    for (let i = 0; i < 10; i++) {
      expect(await asApp(`select check_staff_code($1) as r`, [`GUESS${i}0`], ip)).toEqual({ error: 'wrong_code' })
    }
    expect(await asApp(`select check_staff_code('NURSE42') as r`, [], ip)).toEqual({ error: 'too_many_attempts' })
    // Other addresses (other phones) are not affected.
    expect(await asApp(`select check_staff_code('NURSE42') as r`, [], '10.6.6.7')).toMatchObject({ ok: true })
  })
})

describe('tables are locked', () => {
  for (const table of ['summaries', 'staff_codes', 'ai_usage']) {
    it(`the app cannot read or write ${table} directly`, async () => {
      await expect(asApp(`select count(*) as r from ${table}`)).rejects.toThrow(/permission denied/)
      await expect(asApp(`delete from ${table}`)).rejects.toThrow(/permission denied/)
    })
  }

  it('the app cannot reach the private helpers', async () => {
    await expect(asApp(`select private.authorize('NURSE42') as r`)).rejects.toThrow(/permission denied/)
  })
})

describe('History', () => {
  let id = ''

  it('saves a new summary and lists it with who made it', async () => {
    const saved = await asApp<{ id: string; status: string }>(
      `select save_summary('NURSE42', null, $1, $2, 'draft', 'ai') as r`, [summary('Asha Devi'), meta('Asha Devi', 'SH-1')])
    expect(saved.status).toBe('draft')
    id = saved.id

    const list = await asApp<{ items: Record<string, unknown>[] }>(`select list_summaries('NURSE42') as r`)
    expect(list.items[0]).toMatchObject({
      id, patient_name: 'Asha Devi', uhid: 'SH-1', status: 'draft', source: 'ai',
      created_by_label: 'Ward 2 nurse', created_by_hint: '42', updated_by_label: 'Ward 2 nurse',
    })
    expect(list.items[0]).not.toHaveProperty('summary') // the list stays small
  })

  it('another staff member can open and correct it; printed stays printed', async () => {
    const opened = await asApp<{ summary: unknown }>(`select get_summary('ADMIN99', $1) as r`, [id])
    expect(opened.summary).toEqual(summary('Asha Devi'))

    const printed = await asApp<{ status: string }>(
      `select save_summary('ADMIN99', $1, $2, $3, 'printed', 'ai') as r`, [id, summary('Asha Devi K'), meta('Asha Devi K', 'SH-1')])
    expect(printed.status).toBe('printed')
    const again = await asApp<{ status: string }>(
      `select save_summary('NURSE42', $1, $2, $3, 'draft', 'ai') as r`, [id, summary('Asha Devi K'), meta('Asha Devi K', 'SH-1')])
    expect(again.status).toBe('printed')

    const list = await asApp<{ items: Record<string, unknown>[] }>(`select list_summaries('NURSE42', 'asha') as r`)
    expect(list.items[0]).toMatchObject({ patient_name: 'Asha Devi K', created_by_label: 'Ward 2 nurse', updated_by_label: 'Ward 2 nurse' })
  })

  it('searches by name or UHID, newest first, and treats % as a normal letter', async () => {
    await asApp(`select save_summary('NURSE42', null, $1, $2, 'draft', 'manual') as r`, [summary('Ravi'), meta('Ravi', 'SH-2')])
    const all = await asApp<{ items: { patient_name: string }[] }>(`select list_summaries('NURSE42') as r`)
    expect(all.items.map((i) => i.patient_name)).toEqual(['Ravi', 'Asha Devi K'])
    const byUhid = await asApp<{ items: { patient_name: string }[] }>(`select list_summaries('NURSE42', 'sh-2') as r`)
    expect(byUhid.items.map((i) => i.patient_name)).toEqual(['Ravi'])
    const pct = await asApp<{ items: unknown[] }>(`select list_summaries('NURSE42', '%') as r`)
    expect(pct.items).toEqual([])
    const page2 = await asApp<{ items: { patient_name: string }[] }>(`select list_summaries('NURSE42', '', 1, 1) as r`)
    expect(page2.items.map((i) => i.patient_name)).toEqual(['Asha Devi K'])
  })

  it('needs the right code for everything', async () => {
    const ip = '10.5.5.5'
    expect(await asApp(`select list_summaries('WRONG1') as r`, [], ip)).toEqual({ error: 'wrong_code' })
    expect(await asApp(`select get_summary('WRONG1', $1) as r`, [id], ip)).toEqual({ error: 'wrong_code' })
    expect(await asApp(`select save_summary('WRONG1', null, '{}', '{}', 'draft', 'ai') as r`, [], ip)).toEqual({ error: 'wrong_code' })
  })

  it('refuses bad input', async () => {
    expect(await asApp(`select save_summary('NURSE42', null, '[1]', '{}', 'draft', 'ai') as r`)).toEqual({ error: 'bad_input' })
    expect(await asApp(`select save_summary('NURSE42', null, '{}', '{}', 'final', 'ai') as r`)).toEqual({ error: 'bad_input' })
    expect(await asApp(`select save_summary('NURSE42', null, '{}', '{}', 'draft', 'gpt') as r`)).toEqual({ error: 'bad_input' })
    const huge = { x: 'a'.repeat(310_000) }
    expect(await asApp(`select save_summary('NURSE42', null, $1, '{}', 'draft', 'ai') as r`, [huge])).toEqual({ error: 'bad_input' })
    expect(await asApp(`select save_summary('NURSE42', gen_random_uuid(), '{}', '{}', 'draft', 'ai') as r`)).toEqual({ error: 'not_found' })
  })

  it('only an admin code can delete', async () => {
    expect(await asApp(`select delete_summary('NURSE42', $1) as r`, [id])).toEqual({ error: 'not_admin' })
    expect(await asApp(`select delete_summary('ADMIN99', $1) as r`, [id])).toEqual({ ok: true })
    expect(await asApp(`select get_summary('ADMIN99', $1) as r`, [id])).toEqual({ error: 'not_found' })
  })
})

describe('daily AI limit', () => {
  it('counts photos and summaries separately and stops at the limit', async () => {
    expect(await asApp(`select claim_ai_use('NURSE42', 'photos', 4, 6) as r`)).toEqual({ result: 'ok' })
    expect(await asApp(`select claim_ai_use('NURSE42', 'photos', 4, 6) as r`)).toEqual({ result: 'limit' })
    expect(await asApp(`select claim_ai_use('NURSE42', 'photos', 2, 6) as r`)).toEqual({ result: 'ok' })
    expect(await asApp(`select claim_ai_use('NURSE42', 'summary', 1, 1) as r`)).toEqual({ result: 'ok' })
    expect(await asApp(`select claim_ai_use('NURSE42', 'summary', 1, 1) as r`)).toEqual({ result: 'limit' })
    expect(await asApp(`select claim_ai_use('NURSE42', 'video', 1, 5) as r`)).toEqual({ error: 'bad_input' })
  })
})
