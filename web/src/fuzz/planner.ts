import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { supplies } from '../domain/nutrition/grocery'
import { calendar, initialSettings, type PlannedWeek } from '../app/calendar'
import { regenerate } from '../app/regenerate'
import { recipeIds, withSwap } from '../app/swaps'
import { blankForm, emptyItem, saveRecipe, emptyLibrary, rate } from '../domain/catalog/library'
import { catalog } from '../domain/catalog/generated'
import { q, rounded, sum, zero } from '../domain/nutrition/exact'
import { mealEnergy } from '../domain/nutrition/scaler'
import { excludedIngredient } from '../domain/nutrition/family'
import type { Catalog } from '../domain/nutrition/types'

const day = '2026-12-15'
const foods: Catalog = catalog
const base = structuredClone(initialSettings)
let sample: ReturnType<typeof calendar> | undefined
export function example() {
  return (sample ??= calendar(day, base))
}
const dinner = recipeIds.filter((id) => catalog.meals[id].slot === 2)

function checkTotals(w: PlannedWeek) {
  assert.ok(w.status === 'optimal' || w.status === 'approximate')
  for (const [id, p] of Object.entries(w.plans)) {
    if (p.status === 'infeasible') assert.fail('Infeasible plan was marked publishable')
    assert.equal(sum(p.targets), p.energy.budget)
    assert.equal(sum(p.days.map((d) => d.kcal)), p.weekly_kcal)
    if (!p.limits)
      assert.ok(
        Math.abs(p.weekly_kcal - p.energy.budget) <=
          (p.status === 'optimal' ? 105 : Math.floor(p.energy.budget / 40)),
      )
    for (const [i, d] of p.days.entries()) {
      if (i === w.week.members[id].fast) {
        assert.equal(d.kcal, 0)
        assert.deepEqual(d.meals, [])
        continue
      }
      assert.equal(d.meals.length, p.breakfast?.day === i ? 4 : 3)
      const calories = d.meals.map((m, slot) => {
        const kcal = mealEnergy(foods, m)
        assert.equal(excludedIngredient(foods, m.recipe, w.week.members[id].exclude), undefined)
        if (p.limits) assert.ok(kcal.lte(slot === 1 ? p.limits.snack : p.limits.meal))
        return kcal
      })
      assert.equal(rounded(calories.reduce((s, k) => s.add(k), zero())), d.kcal)
      const strict = p.status === 'optimal'
      assert.ok(d.protein_mg * 100 >= p.protein_floor_mg * (strict ? 100 : 95))
      assert.ok(d.fiber_mg * 100 >= p.fiber_floor_mg * (strict ? 100 : 88))
      const capacity = p.limits
        ? 2 * p.limits.meal + p.limits.snack + Math.round(calories[3]?.valueOf() ?? 0)
        : Infinity
      assert.ok(
        Math.abs(d.kcal - Math.min(capacity, p.targets[i])) <=
          (strict && p.targets[i] < capacity ? 15 : 50),
      )
    }
  }
  for (const [id, row] of Object.entries(w.groceries)) {
    const required = q(row.required)
    const pack = foods.ingredients[id].pack
    const shares = Object.values(row.shares).reduce<ReturnType<typeof q>>((s, n) => s.add(q(n)), zero())
    assert.ok(shares.equals(required))
    assert.ok(q(row.buy).sub(required).equals(q(row.surplus)))
    assert.ok(q(row.surplus).gte(0))
    if (pack != null) assert.ok(q(row.surplus).lt(pack) && q(row.buy).div(pack).d === 1n)
  }
  for (const bag of w.prep) {
    const cooked = Object.values(bag.portions).reduce<ReturnType<typeof q>>((s, n) => s.add(q(n)), zero())
    const raw = cooked.div(foods.ingredients[bag.ingredient].yield!)
    assert.ok(q(bag.raw).mul(2).d === 1n && q(bag.raw).gte(raw) && q(bag.raw).sub(raw).lt('1/2'))
  }
}

const family = fc.record({
  quarters: fc.integer({ min: 1, max: 8 }),
  slots: fc.subarray([0, 1, 2], { minLength: 1 }),
})
export const groceries = fc.property(
  fc.record({
    family: fc.array(family, { minLength: 1, maxLength: 4 }),
    individual: fc.boolean(),
    week: fc.integer({ min: 0, max: 2 }),
  }),
  ({ family, individual, week }) => {
    const w = example().weeks[week]
    const members = Object.fromEntries(
      family.map(({ slots, quarters }, i) => [
        'family-' + i,
        {
          kind: 'child' as const,
          name: 'Child ' + i,
          ageBand: '6-12' as const,
          slots,
          quarters,
          exclude: [],
        },
      ]),
    )
    const bagging = individual ? ('individual' as const) : ('shared_dinner' as const)
    const input = { ...w.week, bagging, family: members }
    const result = supplies(foods, input, w.plans)
    const resultWeek = { ...w, week: input, prep: result.bags, groceries: result.groceries }
    checkTotals(resultWeek)
    for (const [id, diner] of Object.entries(members)) {
      // For ingredients with no yield conversion, the extra grocery shares must
      // equal the selected fraction of each base recipe, including on fast days.
      const totals: Record<string, ReturnType<typeof q>> = {}
      for (const row of input.menu)
        for (const slot of diner.slots) {
          for (const [key, line] of Object.entries(foods.meals[row[slot]].lines)) {
            if (foods.ingredients[key].yield !== undefined) continue
            const quantity = q(typeof line === 'object' ? line.base : line)
              .mul(diner.quarters)
              .div(4)
            totals[key] = (totals[key] ?? zero()).add(quantity)
          }
        }
      for (const [key, total] of Object.entries(totals))
        assert.ok(q(result.groceries[key]?.shares[id] ?? 0).equals(total), key)
    }
  },
)

export const menus = fc.property(
  fc.record({
    seed: fc.integer(),
    sharing: fc.constantFrom('household', 'dinner_only', 'independent'),
    fast: fc.option(fc.integer({ min: 0, max: 6 })),
    refeed: fc.boolean(),
    breakfast: fc.boolean(),
    limits: fc.boolean(),
    budget: fc.constantFrom(14456, 15000, 16018),
    rating: fc.integer({ min: 1, max: 5 }),
    slot: fc.integer({ min: 0, max: 6 }),
    preferred: fc.constantFrom(...dinner),
    excludeFish: fc.boolean(),
  }),
  ({ seed, sharing, fast, refeed, breakfast, limits, budget, rating, slot, preferred, excludeFish }) => {
    const s = structuredClone(base)
    s.home.sharing = sharing
    const b = s.home.profiles.B
    b.average = (budget / 7).toFixed(2)
    b.limits = { enabled: limits, meal: '1000', snack: '500' }
    Object.assign(b.routine, {
      fast,
      feast: null,
      refeed: refeed ? ((fast ?? 1) + 1) % 7 : null,
      breakfast: breakfast ? { time: '08:00', quarters: 2, recipe: 'raspberry' } : undefined,
    })
    s.home.family['family-1'] = {
      name: 'Child',
      kind: 'child',
      ageBand: '6-12',
      quarters: 2,
      exclude: excludeFish ? ['fish'] : [],
      slots: [2],
    }
    s.library = rate(
      rate(rate(emptyLibrary, preferred, 'A', rating), preferred, 'B', 6 - rating),
      preferred,
      'family-1',
      rating,
    )
    const settings = withSwap(
      s,
      example().weeks[0],
      { index: 0, source: 'household', day: slot, slot: 2 },
      'greek',
    )
    const input = { settings, dates: calendar(day, settings) }
    const before = JSON.stringify(input)
    const result = regenerate(input, { scope: 'week', week: 0, keepSwaps: true, allowSeconds: true, seed })
    assert.ok(JSON.stringify(input) === before, 'Generation mutated the saved plan')
    const [first, ...other] = result.dates.weeks
    assert.deepEqual(other, input.dates.weeks.slice(1))
    assert.equal(first.plans.B.energy.budget, budget)
    assert.deepEqual(first.plans.B.targets, input.dates.weeks[0].plans.B.targets)
    assert.equal(first.week.menu[slot][2], 'greek')
    assert.ok(
      JSON.stringify(calendar(day, JSON.parse(JSON.stringify(result.settings))).weeks[0]) ===
        JSON.stringify(first),
      'Week changed after JSON reload',
    )
    if (first.status === 'infeasible') {
      assert.ok(first.conflicts.length || Object.values(first.plans).some((p) => p.status === 'infeasible'))
      assert.deepEqual(first.groceries, {})
      assert.deepEqual(first.prep, [])
    } else {
      checkTotals(first)
      if (excludeFish)
        for (const row of first.week.menu)
          assert.equal(excludedIngredient(foods, row[2], ['fish']), undefined)
    }
  },
)

// A deliberately tiny approved catalog makes weekly feasibility independently
// enumerable. Each dinner changes the day by 91 kcal, with no adjustable lines.
export const weeklyMenus = fc.property(
  fc.record({
    average: fc.integer({ min: 1595, max: 1604 }),
    seed: fc.integer(),
  }),
  ({ average, seed }) => {
    const settings = structuredClone(base)
    const b = settings.home.profiles.B
    settings.home.profiles = { B: b }
    settings.home.lead = 'B'
    b.protein = '0'
    b.fiber = '0'
    b.average = String(average)
    b.exclude = Object.keys(foods.ingredients).filter((id) => id !== 'oats')
    Object.assign(b.routine, { fast: null, feast: null, refeed: null })
    let library = emptyLibrary
    const ids = [100, 100, 234, 210].map((amount, index) => {
      const root = 'dish-' + String(index + 1).repeat(24)
      const form = blankForm()
      form.tier = (['A', 'C', 'D', 'D'] as const)[index]
      form.name = 'Oats ' + index
      form.items = [{ ...emptyItem(), food: 'oats', amount: String(amount), unit: 'g' }]
      form.directions = 'Divide between bowls.'
      library = saveRecipe(library, root, form, true)
      return root + '-v1'
    })
    settings.library = library
    settings.generated = {}
    for (let i = 0; i < 21; i++)
      settings.generated['r' + i] = { rows: { household: [ids[0], ids[1], ids[2]] }, extra: {} }
    const dates = calendar(day, settings)
    assert.ok(
      dates.weeks.every(
        (w) => w.plans.B.status === 'infeasible' && w.plans.B.reason.code === 'WEEKLY_DRIFT',
      ),
    )
    const valid = new Set<number>()
    for (let light = 0; light <= 7; light++) {
      const total = (7 - light) * 1645 + light * 1554
      if (Math.abs(total - average * 7) <= Math.floor((average * 7) / 40)) valid.add(total)
    }
    const result = regenerate(
      { settings, dates },
      { scope: 'repair', week: 0, keepSwaps: true, allowSeconds: true, seed },
    )
    for (const w of result.dates.weeks) {
      const plan = w.plans.B
      assert.ok(
        plan.status !== 'infeasible' && valid.has(plan.weekly_kcal),
        'Missed a feasible weekly combination',
      )
    }
    assert.deepEqual(calendar(day, result.settings), result.dates)
  },
)
