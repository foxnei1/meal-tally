import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { allocate } from '../domain/nutrition/zigzag'
import { estimate } from '../domain/nutrition/tdee'
import { combine, dayOptions, type Bands } from '../domain/nutrition/scaler'
import type { Catalog, Member, Targets } from '../domain/nutrition/types'

const weekday = fc.option(fc.integer({ min: 0, max: 6 }))
const baseMember: Member = { mode: 'household', exclude: [], protein: 0, tdee: 2200, goal_mode: 'maintain' }

export const allocation = fc.property(
  fc.record({
    fast: weekday,
    feast: weekday,
    refeed: weekday,
    maintenance: fc.integer({ min: 18000, max: 45000 }),
    average: fc.integer({ min: 12000, max: 35000 }),
    goal: fc.constantFrom('maintain', 'gain_rate', 'loss_rate', 'manual_average'),
    rate: fc.integer({ min: 1, max: 20 }),
    offset: fc.integer({ min: -100, max: 100 }),
  }),
  ({ fast, feast, refeed, maintenance, average, goal, rate, offset }) => {
    const member: Member = {
      ...baseMember,
      fast,
      feast,
      refeed,
      goal_mode: goal,
      tdee: (maintenance / 10).toFixed(1),
      adjustment_kcal: offset,
      ...(goal === 'manual_average' ? { average: (average / 10).toFixed(1) } : {}),
      ...(goal === 'loss_rate' ? { loss_lb_per_week: (rate / 10).toFixed(1) } : {}),
      ...(goal === 'gain_rate' ? { gain_lb_per_week: (rate / 10).toFixed(1) } : {}),
    }
    const energy = estimate(member)
    // Compute the expected budget independently, in integer tenths of a kcal.
    const daily = goal === 'manual_average' ? average : maintenance
    const change = goal === 'gain_rate' ? rate : goal === 'loss_rate' ? -rate : 0
    const expected = Math.floor((7 * daily + 5) / 10) + change * 350 + 7 * offset
    assert.equal(energy.budget, expected)
    const special = [fast, feast, refeed].filter((day) => day !== null)
    if (new Set(special).size !== special.length) {
      assert.throws(() => allocate(member, energy), /DAY_COLLISION/)
      return
    }
    const days = allocate(member, energy)
    assert.equal(days.length, 7)
    assert.equal(
      days.reduce((total, n) => total + n, 0),
      expected,
    )
    for (const [day, n] of days.entries())
      assert.ok(Number.isSafeInteger(n) && (day === fast ? n === 0 : n > 0))
    const ordinary = days.filter((_, i) => !special.includes(i))
    assert.ok(Math.max(...ordinary) - Math.min(...ordinary) <= 1)
    if (feast !== null) assert.ok(10 * days[feast] <= maintenance)
    if (refeed !== null) assert.ok(days[refeed] >= Math.max(...ordinary))
  },
)

const food = fc.record({
  kcal: fc.integer({ min: 101, max: 500 }),
  protein: fc.integer({ min: 3, max: 35 }),
  fiber: fc.integer({ min: 0, max: 12 }),
})
const keys = ['first', 'snack', 'dinner']
const amounts = [1, 2, 3, 4]
const anchor = fc.tuple(
  fc.constantFrom(...amounts),
  fc.constantFrom(...amounts),
  fc.constantFrom(...amounts),
)

// One small exhaustive oracle. Each adjustable ingredient has four half-unit
// choices. Compute all 64 combinations without the production search or pruning.
export const portions = fc.property(
  fc.record({
    food: fc.tuple(food, food, food),
    anchor,
    second: fc.constantFrom(null, 0 as const, 1 as const),
    breakfast: fc.boolean(),
    offset: fc.constantFrom(-51, -50, -16, -15, 0, 15, 16, 50, 51),
    limits: fc.option(
      fc.record({ meal: fc.integer({ min: 450, max: 1100 }), snack: fc.integer({ min: 175, max: 600 }) }),
    ),
    protein: fc.integer({ min: 0, max: 110 }),
    fiber: fc.integer({ min: 0, max: 32 }),
  }),
  ({ food, second, anchor, breakfast, offset, limits, protein, fiber }) => {
    const catalog: Catalog = { ingredients: {}, meals: {} }
    for (const [slot, key] of keys.entries()) {
      catalog.ingredients[key] = { ...food[slot], state: 'raw', unit: 'g', gPerUnit: 100 }
      catalog.meals[key] = {
        slot,
        lines: { [key]: { base: 1, min: '1/2', max: 2, step: '1/2', role: 'protein_lever' } },
      }
    }
    const extra = breakfast ? food[0].kcal : 0
    const twice = (slot: number) => (slot === second ? 2 : 1)
    const calories = (a: number[]) =>
      Math.round(a.reduce((sum, n, i) => sum + n * food[i].kcal * twice(i), 2 * extra) / 2)
    const target = calories(anchor) + offset
    const p: Targets = {
      energy: estimate(baseMember),
      dates: ['2026-12-13'],
      targets: [target],
      warnings: [],
      schedule: { daily_18_6: false, window: null, meal_times: [], fast_interval: null },
      limits: limits ?? undefined,
      protein_floor_mg: protein * 1000,
      fiber_floor_mg: fiber * 1000,
      breakfast: breakfast
        ? {
            day: 0,
            meal: { recipe: 'first', quantities: { first: 1 } },
            kcal: extra,
            protein: food[0].protein * 1000,
            fiber: food[0].fiber * 1000,
          }
        : undefined,
    }
    const capacity = limits ? 2 * limits.meal + limits.snack + extra : Infinity
    const sets = [new Set<number>(), new Set<number>()]
    for (const a of amounts)
      for (const b of amounts)
        for (const c of amounts) {
          const row = [a, b, c]
          if (
            limits &&
            (extra > limits.meal ||
              row.some((n, i) => n * twice(i) * food[i].kcal > 2 * (i === 1 ? limits.snack : limits.meal)))
          )
            continue
          const nutrient = (key: 'protein' | 'fiber') =>
            row.reduce((sum, n, i) => sum + n * twice(i) * food[i][key], breakfast ? 2 * food[0][key] : 0) *
            500
          const pro = nutrient('protein'),
            fib = nutrient('fiber'),
            kcal = calories(row)
          const gap = Math.abs(kcal - Math.min(target, capacity))
          if (gap <= 50 && pro >= 950 * protein && fib >= 880 * fiber) sets[1].add(kcal)
          if (gap <= (target >= capacity ? 50 : 15) && pro >= 1000 * protein && fib >= 1000 * fiber)
            sets[0].add(kcal)
        }
    const result = dayOptions(catalog, keys, p, 0, breakfast, false, second ?? undefined)
    const actual =
      'bands' in result ? result.bands.map((band) => new Set(band.keys())) : [new Set(), new Set()]
    assert.deepEqual(actual, sets, 'Reachable calorie totals disagree with the exhaustive search')
  },
)

// Compare the weekly search with direct enumeration of up to 2^7 menus.
// Keep the daily scores simple so ties are decided by drift, then positions.
const offsets = fc.uniqueArray(fc.integer({ min: -50, max: 50 }), { minLength: 1, maxLength: 2 })
export const weekly = fc.property(
  fc.record({
    choices: fc.array(offsets, { minLength: 7, maxLength: 7 }),
    budget: fc.integer({ min: 9800, max: 21000 }),
    strict: fc.boolean(),
  }),
  ({ choices, budget, strict }) => {
    const limit = strict ? 105 : Math.floor(budget / 40)
    const daily = choices.map((_, i) => Math.floor(budget / 7) + Number(i < budget % 7))
    const options: Bands[0][] = choices.map(
      (d, i) =>
        new Map(
          d.map((delta, pos) => {
            const kcal = daily[i] + delta
            return [
              kcal,
              {
                day: {
                  meals: [],
                  kcal,
                  protein_mg: 0,
                  fiber_mg: 0,
                  delta_kcal: delta,
                  delta_protein_mg: 0,
                  delta_fiber_mg: 0,
                },
                score: [0, 0, Math.abs(delta), 0, 0, 0],
                positions: [pos],
              },
            ]
          }),
        ),
    )
    let best: number[] | undefined
    let error = Infinity,
      drift = Infinity
    function visit(i: number, row: number[], total: number, cost: number) {
      if (i < 7) {
        for (const delta of choices[i]) visit(i + 1, [...row, delta], total + delta, cost + Math.abs(delta))
        return
      }
      if (Math.abs(total) <= limit && (cost < error || (cost === error && Math.abs(total) < drift))) {
        best = row
        error = cost
        drift = Math.abs(total)
      }
    }
    visit(0, [], 0, 0)
    assert.deepEqual(
      combine(options, budget, limit)?.map((day) => day.delta_kcal),
      best,
      'Weekly result differs from exhaustive search',
    )
  },
)
