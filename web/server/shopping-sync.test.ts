import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { purchase } from '../src/app/kitchen'

// Single in-memory Postgres session. Switch roles and simulated JWT subjects
// between requests to replay interleaved edits from two stale phone snapshots.
const db = new PGlite()
const house = randomUUID()
const other = randomUUID()
const owner = randomUUID()
const adult = randomUUID()
const outsider = randomUUID()
const first = {
  chicken: purchase('chicken', { required: 99, buy: 100, surplus: 1, shares: {} }),
  rice: purchase('rice', { required: 200, buy: 200, surplus: 0, shares: {} }),
}
const second = { ...first, chicken: { ...first.chicken, required: 102, buy: 104 } }

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
    $$;
    grant usage on schema auth to authenticated;
  `)
  await db.exec(await readFile(new URL('../../supabase/tests/shopping.sql', import.meta.url), 'utf8'))
}, 30000)
afterAll(async () => {
  await db.close()
})

async function phone(id: string) {
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
}
async function publish(revision: number, purchases: object, id = house) {
  const { rows } = await db.query<{ plan: string }>(
    "select shopping_test.publish_week($1,'2026-06-14',$2,$3) as plan",
    [id, revision, JSON.stringify(purchases)],
  )
  return rows[0].plan
}
async function check(plan: string, key: string, desired: boolean, version: number, id = house) {
  const { rows } = await db.query<{
    result: { status: string; row: { version: number; checked: boolean; updated_by: string } }
  }>('select shopping_test.set_checked($1,$2,$3,$4,$5) as result', [id, plan, key, desired, version])
  return rows[0].result
}
async function refresh() {
  const { rows } = await db.query<{ item_key: string; checked: boolean; version: number }>(
    `select item_key, checked, version from shopping_test.week_heads
      join shopping_test.grocery_checks using (household_id,plan_id) order by item_key`,
  )
  return Object.fromEntries(
    rows.map((row) => [row.item_key, { checked: row.checked, version: row.version }]),
  )
}
beforeEach(async () => {
  await db.exec('reset role; truncate auth.users, shopping_test.households cascade')
  await db.query('insert into auth.users values ($1),($2),($3)', [owner, adult, outsider])
  await db.query('insert into shopping_test.households values ($1),($2)', [house, other])
  await db.query(
    `insert into shopping_test.household_users values
    ($1,$2,'owner'),($1,$3,'adult'),($4,$5,'owner')`,
    [house, owner, adult, other, outsider],
  )
  await phone(owner)
})

it('keeps separate phone edits, carries unchanged purchases and rejects stale plans', async () => {
  const plan = await publish(0, first)
  const a = await refresh()
  await phone(adult)
  const b = await refresh()
  await phone(owner)
  expect((await check(plan, 'chicken', true, a.chicken.version)).row.updated_by).toBe(owner)
  await phone(adult)
  expect((await check(plan, 'rice', true, b.rice.version)).row.updated_by).toBe(adult)
  const checked = { chicken: { checked: true, version: 1 }, rice: { checked: true, version: 1 } }
  expect(await refresh()).toEqual(checked)
  await phone(owner)
  expect(await refresh()).toEqual(checked)
  await expect(publish(0, first)).rejects.toThrow('PLAN_CONFLICT')
  await phone(adult)
  await publish(1, second)
  await phone(owner)
  await expect(check(plan, 'rice', false, 1)).rejects.toThrow('PLAN_CONFLICT')
  await expect(publish(1, first)).rejects.toThrow('PLAN_CONFLICT')
  expect(await refresh()).toEqual({
    chicken: { checked: false, version: 0 },
    rice: { checked: true, version: 0 },
  })
  const previous = await db.query('select checked from shopping_test.grocery_checks where plan_id=$1', [
    plan,
  ])
  expect(previous.rows).toEqual([{ checked: true }, { checked: true }])
})

it('accepts a retry without changing attribution and returns the latest item on conflict', async () => {
  const plan = await publish(0, first)
  const saved = await check(plan, 'rice', true, 0)
  await phone(adult)
  expect(await check(plan, 'rice', true, 0)).toEqual(saved)
  expect(await check(plan, 'rice', false, 0)).toEqual({ ...saved, status: 'ITEM_CONFLICT' })
  expect((await check(plan, 'rice', false, 1)).row).toMatchObject({
    checked: false,
    version: 2,
    updated_by: adult,
  })
  await expect(check(plan, 'unknown', true, 0)).rejects.toThrow()
})
it('resets a changed product or pack even if the required amount stays the same', async () => {
  const plan = await publish(0, first)
  await check(plan, 'rice', true, 0)
  await check(plan, 'chicken', true, 0)
  await publish(1, {
    rice: { ...first.rice, pack: 200 },
    chicken: { ...first.chicken, product: '0000000000001' },
  })
  expect(await refresh()).toEqual({
    chicken: { checked: false, version: 0 },
    rice: { checked: false, version: 0 },
  })
})

it('denies anonymous access, outsider reads and writes, identity-less sessions and revoked access', async () => {
  const plan = await publish(0, first)
  await db.exec('set role anon')
  await expect(refresh()).rejects.toMatchObject({ code: '42501' })
  await expect(check(plan, 'rice', true, 0)).rejects.toMatchObject({ code: '42501' })
  for (const id of [outsider, '']) {
    await phone(id)
    expect(await refresh()).toEqual({})
    for (const table of ['weekly_plans', 'week_heads', 'grocery_checks']) {
      expect((await db.query('select * from shopping_test.' + table)).rows).toEqual([])
    }
    await expect(check(plan, 'rice', true, 0)).rejects.toMatchObject({ code: '42501' })
    await expect(publish(1, second)).rejects.toMatchObject({ code: '42501' })
  }
  await phone(adult)
  expect((await refresh()).rice.checked).toBe(false)
  await db.exec('reset role')
  await db.query('delete from shopping_test.household_users where auth_user_id=$1', [adult])
  await db.exec('set role authenticated') // same subject as before removal
  expect(await refresh()).toEqual({})
  await expect(check(plan, 'rice', true, 0)).rejects.toMatchObject({ code: '42501' })
})
it('blocks direct edits, self-enrollment and cross-household plan references', async () => {
  const plan = await publish(0, first)
  await phone(adult)
  expect((await db.query('select auth_user_id from shopping_test.household_users')).rows).toEqual([
    { auth_user_id: adult },
  ])
  await expect(
    db.query("insert into shopping_test.household_users values ($1,$2,'owner')", [other, adult]),
  ).rejects.toMatchObject({ code: '42501' })
  for (const statement of [
    "update shopping_test.household_users set role='owner'",
    "update shopping_test.weekly_plans set purchases='{}'",
    'update shopping_test.grocery_checks set checked=true',
    'delete from shopping_test.week_heads',
  ])
    await expect(db.exec(statement)).rejects.toMatchObject({ code: '42501' })
  await phone(outsider)
  await expect(check(plan, 'rice', true, 0, other)).rejects.toThrow('PLAN_CONFLICT')
  await db.exec('reset role')
  await expect(
    db.query(
      "insert into shopping_test.grocery_checks(household_id,plan_id,item_key) values ($1,$2,'rice')",
      [other, plan],
    ),
  ).rejects.toMatchObject({ code: '23503' })
})
