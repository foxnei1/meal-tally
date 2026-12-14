import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { checked, recordFor, sample } from '../src/data/planRecord'

const db = new PGlite()
const a = randomUUID(),
  b = randomUUID(),
  outsider = randomUUID(),
  house = randomUUID(),
  other = randomUUID()
const first = recordFor(sample, 1)
const chicken = {
  week: '2026-12-13',
  food: 'chicken',
  purchase: { form: 'raw', unit: 'oz', required: 99, buy: 100 },
}
const rice = { ...chicken, food: 'rice' }
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
    $$;
    grant usage on schema auth to authenticated;
  `)
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261213224123_household_sync.sql', import.meta.url),
      'utf8',
    ),
  )
}, 30000)
afterAll(async () => {
  await db.close()
})
async function as(actor: string) {
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor])
}
beforeEach(async () => {
  await db.exec('reset role; truncate auth.users,meal_private.households cascade')
  await db.query('insert into auth.users values ($1),($2),($3)', [a, b, outsider])
  await db.query('insert into meal_private.households(id) values ($1),($2)', [house, other])
  await db.query(
    "insert into meal_private.household_users values ($1,$2,'owner'),($1,$3,'adult'),($4,$5,'owner')",
    [house, a, b, other, outsider],
  )
  await as(a)
})
type Result = { status: string; version: number; plan: typeof first; house: string }
async function run(sql: string, args: unknown[]) {
  return (await db.query<{ data: Result }>('select public.' + sql + ' as data', args)).rows[0].data
}
const read = (known: number | null = null) => run('meal_read($1,$2)', [house, known])
const write = (version: number, plan: unknown, item: unknown = null) =>
  run('meal_write($1,$2,$3,$4)', [house, version, plan, item])
it('protects the first publish, reads from another device, and rejects stale replacements', async () => {
  expect(await read()).toMatchObject({ status: 'loaded', version: 0, plan: null })
  expect((await write(0, {})).status).toBe('invalid')
  expect(checked((await write(0, first)).plan).revision).toBe(1)
  await as(b)
  expect(await read(1)).toEqual({ status: 'current' })
  expect((await write(0, first)).status).toBe('conflict')
  const next = recordFor({ ...first, configured: true }, 4)
  expect((await write(1, next)).plan.revision).toBe(4)
  await as(a)
  expect((await write(1, first)).status).toBe('conflict')
  expect((await read()).plan.configured).toBe(true)
})
it('merges independent checks, retries desired values once and refuses outdated changes', async () => {
  await write(0, first)
  await write(1, null, chicken)
  await as(b)
  const both = await write(1, null, rice)
  expect(both.version).toBe(3)
  expect(Object.keys(checked(both.plan).shopping[chicken.week]).sort()).toEqual(['chicken', 'rice'])
  expect((await write(1, null, rice)).version).toBe(3)
  expect((await write(1, null, { ...chicken, purchase: null })).status).toBe('conflict')
  const latest = await write(3, null, { ...chicken, purchase: null })
  expect(latest.plan.shopping[chicken.week].chicken).toBeUndefined()
  expect((await write(1, null, chicken)).status).toBe('conflict')
  await write(4, recordFor(latest.plan, 5))
  expect((await write(4, null, chicken)).status).toBe('conflict')
})
it('isolates membership, checks revocation even on poll, and denies unauthenticated or direct writes', async () => {
  await write(0, first)
  await as(outsider)
  expect((await read(1)).house).toBe(other)
  expect((await write(1, null, rice)).status).toBe('denied')
  await expect(db.exec('update meal_private.households set generation=1')).rejects.toThrow()
  await expect(db.exec('delete from meal_private.household_users')).rejects.toThrow()
  await db.exec('reset role')
  await db.query('delete from meal_private.household_users where auth_user_id=$1', [a])
  await as(a)
  expect((await read(1)).status).toBe('denied')
  expect((await write(1, null, rice)).status).toBe('denied')
  await as('')
  expect((await read()).status).toBe('denied')
  await db.exec('set role anon')
  await expect(read()).rejects.toThrow()
  await expect(write(1, null, rice)).rejects.toThrow()
})
