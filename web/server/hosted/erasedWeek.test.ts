import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import * as v from 'valibot'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { calendar } from '../../src/app/calendar'
import { toggleItem } from '../../src/app/kitchen'
import { historySchema, snapshot, type Snapshot } from '../../src/data/history'
import { recordFor, sample } from '../../src/data/planRecord'
import { exportBackup, previewBackup } from '../../src/domain/backups/backup'
import { catalogFor, copyForm } from '../../src/domain/catalog/library'
import { supplies } from '../../src/domain/nutrition/grocery'
import { prepareHouseholdDatabase } from '../householdFixture'
import { household } from './household'
import type { Bindings } from './http'

const today = '2026-06-16'
const db = new PGlite()
beforeAll(() => prepareHouseholdDatabase(db), 30000)
afterAll(() => db.close())

async function redact(week: Snapshot | Record<string, unknown>, person = 'B') {
  const result = await db.query<{ row: Record<string, unknown> | null }>(
    'select meal_private.redact_week($1::jsonb, $2) as row',
    [week, person],
  )
  return result.rows[0].row
}

const base = { house: randomUUID(), version: 3 }
const account = {
  id: randomUUID(),
  email: 'owner@example.test',
  tag: 'test',
  access: 'local',
  refresh: 'local',
  renewAt: 0,
  checkAt: 0,
  until: 0,
}
const env: Bindings = {
  AUTH_LIMIT: { limit: async () => ({ success: true }) },
  SHOPPERS: { idFromName: (name) => name, get: vi.fn() },
}
const call = (body: object, send: typeof fetch) =>
  household(
    new Request('https://test.invalid/api/household', { method: 'POST', body: JSON.stringify(body) }),
    env,
    account,
    send,
  )
const read = (weeks: unknown[]) =>
  call({ ...base, action: 'history', offset: 0 }, async () => Response.json({ status: 'history', weeks }))

it.each(['shared_dinner', 'individual'] as const)(
  'reconciles %s history with the surviving plates and preserves logged days through backup',
  async (bagging) => {
    const plan = recordFor({ ...sample, configured: true }, 2)
    plan.settings.home.bagging = bagging
    plan.settings.home.family['family-abcd'] = {
      name: 'Sam',
      kind: 'adult',
      ageBand: null,
      quarters: 2,
      slots: [2],
      exclude: [],
    }
    const data = calendar(today, plan.settings).weeks[0]
    plan.shopping = toggleItem({}, data, 'chicken', true)
    const original = snapshot(plan, data, 2)
    const stripped = await redact(original)
    expect(stripped).toMatchObject({ erased: true, list: { chicken: { checked: true } } })
    expect(stripped!.list).not.toHaveProperty('chicken.required')
    expect(stripped!.list).not.toHaveProperty('chicken.buy')
    expect(stripped!.people).not.toHaveProperty('B')
    for (const bag of stripped!.bags as object[]) {
      expect(bag).not.toHaveProperty('portions.B')
      expect(bag).not.toHaveProperty('raw')
    }
    const response = await read([stripped])
    expect(response.status).toBe(200)
    const [restored] = v.parse(historySchema, (await response.json()).weeks)

    // Independent oracle using the normal grocery engine with the original
    // solved portions. A new solve could change the remaining adult's meals.
    delete data.plans.B
    delete data.week.members.B
    const { bags, groceries } = supplies(catalogFor(data.week.editions), data.week, data.plans)
    const expected = snapshot(plan, { ...data, groceries, prep: bags }, 2, original.at)
    expected.list.chicken.checked = true
    expect(restored).toEqual(expected)
    expect(restored.list.chicken.required).not.toEqual(original.list.chicken.required)
    expect(restored.people.A).toEqual(original.people.A)
    expect(restored.people['family-abcd']).toEqual(original.people['family-abcd'])

    delete plan.settings.home.profiles.B
    plan.shopping = {}
    plan.history = [restored]
    plan.journals.A = {
      [today]: { weightLb: 183, goalLoss: null, intake: { status: 'as_planned', kcal: 2250, revision: '2' } },
    }
    const backup = (await previewBackup((await exportBackup(plan)).text, today)).plan
    const lead = backup.settings.home.lead
    expect(backup.history![0].people[lead]).toEqual(original.people.A)
    expect(backup.journals[lead]).toEqual(plan.journals.A)
    expect(Object.keys(backup.history![0].people)).toHaveLength(2)

    // A second deletion operates on the stored intermediate row. It must
    // also work if no device ever opened history after the first deletion.
    const twice = await redact(stripped!, 'A')
    const familyOnly = await read([twice])
    expect(familyOnly.status).toBe(200)
    const [family] = v.parse(historySchema, (await familyOnly.json()).weeks)
    expect(family.people).toEqual({ 'family-abcd': original.people['family-abcd'] })
    expect(family.list.chicken.checked).toBe(true)
    const solo = supplies(catalogFor(data.week.editions), data.week, {})
    expect(family.list.chicken.required).toBe(solo.groceries.chicken.required)
    expect(family.bags.map((bag) => bag.raw)).toEqual(solo.bags.map((bag) => bag.raw))
  },
)

it('preserves older weeks and only the custom recipes the remaining diners used', async () => {
  const plan = recordFor({ ...sample, configured: true }, 2)
  const frozen = snapshot(plan, calendar(today, plan.settings).weeks[0], 2)
  const legacy = '5b24a7372e00cf55b7b92a85724c42e1a334dc12a56d67ce28b4300243f378ec'
  frozen.catalog = legacy
  const firstMeal = (person: string) =>
    frozen.people[person].days.flatMap((day) => day.meals).find(
      (meal) => !frozen.bags.some((bag) => bag.recipe === meal.recipe),
    )!
  const a = firstMeal('A')
  const b = firstMeal('B')
  const served = 'dish-' + 'a'.repeat(24) + '-v1'
  const removed = 'dish-' + 'b'.repeat(24) + '-v1'
  frozen.editions = { [served]: copyForm(a.recipe), [removed]: copyForm(b.recipe) }
  a.recipe = served
  b.recipe = removed
  expect(v.is(historySchema, [frozen])).toBe(true)
  const stripped = await redact(frozen)
  expect(stripped!.editions).toEqual({ [served]: frozen.editions[served] })
  const [remaining] = v.parse(historySchema, (await (await read([stripped])).json()).weeks)
  expect(remaining.editions).toEqual({ [served]: frozen.editions[served] })
  const first = { ...remaining, revision: 1 }
  expect(await redact(first)).toEqual(first)
  expect(await redact(first, 'A')).toBeNull()
  const response = await read([first, stripped])
  expect(response.status).toBe(200)
  expect((await response.json()).weeks).toEqual([first, { ...remaining, catalog: legacy }])
})

it('keeps the erasure marker private and fails closed on inconsistent recovered bags', async () => {
  const plan = recordFor({ ...sample, configured: true }, 2)
  const frozen = snapshot(plan, calendar(today, plan.settings).weeks[0], 2)
  const stripped = await redact(frozen)
  const send = vi.fn<typeof fetch>()
  for (const action of ['edit', 'save']) {
    const response = await call({ ...base, action, plan, weeks: [stripped] }, send)
    expect(response.status).toBe(400)
  }
  expect(send).not.toHaveBeenCalled()
  expect((await read([{ ...stripped, bags: [] }])).status).toBe(503)
  expect((await read([{ ...stripped, list: frozen.list }])).status).toBe(503)
  expect((await read([stripped, stripped])).status).toBe(503)
})
