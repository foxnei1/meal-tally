import { expect, it } from 'vitest'
import raw from '../../../../reference/python/personalized_week.json'
import { catalog } from '../catalog/generated'
import { asPlanned } from './calibration'
import { q, sum } from './exact'
import { solve } from './household'
import { dayOptions } from './scaler'
import { preview } from './schedule'
import { estimate } from './tdee'
import { allocate } from './zigzag'
import type { Catalog, Week } from './types'

const week = raw as Week

it('keeps inactive goals out of the budget and rounds a half-kcal exactly once', () => {
  const a = week.members.A,
    b = week.members.B
  expect(estimate({ ...a, average: '23801/14', loss_lb_per_week: 100 }).budget).toBe(11901)
  expect(estimate({ ...b, average: 100 })).toEqual(estimate(b))
  expect(
    estimate({
      ...b,
      biometrics: {
        weight_kg: '92.53284348',
        height_cm: '182.88',
        activity: '1.55',
        equation: 'male',
        age: 40,
      },
    }),
  ).toEqual(estimate(b))
})

it('preserves the weekly budget for every legal combination of personal events', () => {
  const a = week.members.A,
    energy = estimate(a)
  const days = [0, 1, 2, 3, 4, 5, 6]
  let legal = 0
  for (const fast of [...days, null])
    for (const feast of [...days, null])
      for (const refeed of [...days, null]) {
        const events = [fast, feast, refeed].filter((d) => d !== null)
        const run = () => allocate({ ...a, fast, feast, refeed }, energy)
        if (new Set(events).size !== events.length) {
          expect(run).toThrow('DAY_COLLISION')
          continue
        }
        legal++
        const targets = run()
        expect(sum(targets)).toBe(11900)
        expect(targets.every((t, i) => (t === 0) === (i === fast))).toBe(true)
        if (feast !== null) expect(targets[feast]).toBe(2453)
      }
  expect(legal).toBe(358)
})

it.each([
  ['2026-03-08', '02:30'],
  ['2026-11-01', '01:30'],
])('rejects missing and repeated local times on %s', (week_start, window_start) => {
  const data = structuredClone(week)
  data.members.B.window_start = window_start
  expect(preview({ ...data, week_start })).toEqual({
    status: 'invalid',
    reason: { member: 'B', code: 'INVALID_LOCAL_TIME' },
  })
})

it('flags bad biometrics before evaluating any meals', () => {
  const data = structuredClone(week)
  data.members.B.biometrics!.height_cm = 183
  let calls = 0
  expect(() =>
    solve(catalog, data, () => {
      calls++
      return false
    }),
  ).toThrow('AMBIGUOUS_UNITS')
  expect(calls).toBe(0)
  for (const value of [Number.NaN, Infinity, '1/0', '']) expect(() => q(value)).toThrow()
})

it.each([
  [1815, 100, 25, 2],
  [1816, 100, 25, 1],
  [1850, 95, 22, 1],
  [1851, 95, 22, 0],
  [1750, 95, 22, 1],
  [1749, 95, 22, 0],
  [1800, '94.999', 25, 0],
  [1800, 100, '21.999', 0],
])(
  'enforces inclusive day limits at %s kcal, %s g protein and %s g fiber',
  (kcal, protein, fiber, count) => {
    const data = preview(week)
    if (data.status !== 'valid') throw Error('Invalid example')
    const seed: Catalog = {
      ingredients: { base: { kcal, protein, fiber, state: 'cooked', unit: 'g', gPerUnit: 1 } },
      meals: { fixed: { slot: 0, lines: { base: 100 } } },
    }
    const result = dayOptions(
      seed,
      ['fixed'],
      { ...data.plans.A, protein_floor_mg: 100000 },
      0,
      false,
      false,
    )
    expect('bands' in result ? result.bands.filter((b) => b.size > 0).length : 0).toBe(count)
  },
)

it('freezes confirmed intake including zero at the chosen revision', () => {
  const day = '2026-06-15'
  const publication = { revision: 'r1', kcal: { [day]: 0 } }
  const entry = asPlanned(day, publication)
  publication.kcal[day] = 1700
  publication.revision = 'r2'
  expect(entry).toEqual({ status: 'as_planned', kcal: 0, revision: 'r1' })
  expect(() => asPlanned('2026-06-16', publication)).toThrow()
})

it('uses active diners for exclusions and keeps each shared preview independent', () => {
  const data = structuredClone(week)
  data.members.A.exclude = ['sesame']
  data.menu[1][2] = 'shawarma'
  const allowed = solve(catalog, data)
  expect(allowed.status).toBe('optimal')
  data.members.B.exclude = ['sesame']
  const blocked = solve(catalog, data)
  expect(blocked.plans.B).toMatchObject({
    status: 'infeasible',
    reason: { day: 1, slot: 2, code: 'EXCLUSION_CONFLICT', ingredient: 'tahini' },
  })
  expect(blocked.groceries).toEqual({})
  expect(blocked.plans.A).toEqual(allowed.plans.A)
})
