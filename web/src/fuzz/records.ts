import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import { calibrate, type History } from '../domain/nutrition/calibration'
import { q } from '../domain/nutrition/exact'
import { importRecipe } from '../domain/catalog/import'
import { compile, emptyLibrary, rate, saveRecipe } from '../domain/catalog/library'
import { preference } from '../app/preferences'

const dates = Array.from({ length: 22 }, (_, i) =>
  new Date(Date.UTC(2026, 2, 1 + i)).toISOString().slice(0, 10),
)
const weight = fc.integer({ min: 100, max: 250 })
export const progress = fc.property(
  fc.record({
    weights: fc.tuple(weight, weight, weight, weight),
    intake: fc.array(fc.integer({ min: 0, max: 4500 }), { minLength: 21, maxLength: 21 }),
    missing: fc.option(fc.integer({ min: 0, max: 20 })),
    weighIn: fc.option(fc.integer({ min: 0, max: 3 })),
    goal: fc.integer({ min: -2, max: 2 }),
  }),
  ({ weights, intake, missing, weighIn, goal }) => {
    const h: History = {
      first_weigh_in: dates[0],
      latest_weigh_in: dates[21],
      weights_lb: {},
      intake: {},
      goals_lb_per_week: {},
    }
    for (const [i, w] of weights.entries()) {
      h.weights_lb[dates[7 * i]] = i === weighIn ? null : w
      h.goals_lb_per_week[dates[7 * i]] = goal
    }
    for (const [i, kcal] of intake.entries())
      h.intake[dates[i]] = i === missing ? { status: 'untracked' } : { status: 'adjusted', kcal }
    const result = calibrate(h)
    assert.deepEqual(result.missing_weights, weighIn === null ? [] : [dates[7 * weighIn]])
    assert.deepEqual(result.missing_intake, missing === null ? [] : [dates[missing]])
    if (missing !== null || weighIn !== null) {
      assert.equal(result.window, null)
      assert.equal(result.review, null)
      return
    }
    const total = intake.reduce((sum, n) => sum + n, 0)
    assert.ok(result.window)
    assert.equal(result.window.confirmed_kcal, total)
    assert.ok(
      q(result.window.estimated_kcal_per_day)
        .mul(21)
        .equals(total + 3500 * (weights[0] - weights[3])),
    )
    const differences = weights.slice(1).map((w, i) => weights[i] - w - goal)
    assert.equal(
      result.review,
      differences.every((n) => n > 0.5) ? 'faster' : differences.every((n) => n < -0.5) ? 'slower' : null,
    )
  },
)

const root = 'dish-' + 'a'.repeat(24)
export const recipes = fc.property(
  fc.record({
    serves: fc.integer({ min: 1, max: 99 }),
    whole: fc.integer({ min: 1, max: 8 }),
    units: fc.constantFrom('g', 'grams', 'kg', 'oz', 'lb'),
    fraction: fc.constantFrom('', '½', ' 1/3', '.25'),
    stars: fc.integer({ min: 0, max: 5 }),
    other: fc.integer({ min: 1, max: 5 }),
  }),
  ({ serves, whole, units, fraction, stars, other }) => {
    const name = 'Fruit bowl'
    const ingredient = whole + fraction + ' ' + units + ' blueberries'
    const steps = 'Divide between bowls.'
    const text = importRecipe(
      [name, 'Serves ' + serves, 'Meal: Snack', 'Ingredients', ingredient, 'Instructions', steps].join(
        '\n',
      ),
    )
    const json = importRecipe(
      JSON.stringify({
        name,
        recipeYield: serves,
        recipeCategory: 'Snack',
        recipeIngredient: [ingredient],
        recipeInstructions: [{ text: steps }],
      }),
    )
    const dish = compile(text)
    assert.deepEqual(compile(json), dish)
    assert.deepEqual(importRecipe(JSON.stringify(text)), text)
    assert.equal(text.items[0].original, ingredient)
    const scale = { g: '1', grams: '1', kg: '1000', oz: '28.349523125', lb: '453.59237' }[units]
    const amount = q(whole).add(
      fraction === '½' ? '1/2' : fraction === ' 1/3' ? '1/3' : fraction === '.25' ? '1/4' : 0,
    )
    const value = dish.lines.blueberries
    assert.ok(
      typeof value !== 'object' &&
        q(value)
          .mul(serves)
          .equals(amount.mul(q(scale))),
    )
    const original = saveRecipe(emptyLibrary, root, text, true)
    const edited = saveRecipe(original, root, { ...text, name: 'Edited bowl' }, true)
    const rated = rate(rate(edited, root + '-v1', 'A', stars), root + '-v2', 'B', other)
    assert.equal(rated.editions[root + '-v1'].name, name)
    assert.equal(preference(rated, root + '-v2', ['A']).average, stars || null)
    assert.equal(preference(rated, root + '-v1', ['B']).average, other)
    assert.deepEqual(original.ratings, {})
    // Keep unknown ingredients or incompatible measures out of approved menus.
    const invalid = importRecipe(
      [name, 'Serves 2', 'Ingredients', whole + ' tbsp blueberries', 'Instructions', steps].join('\n'),
    )
    assert.throws(() => compile(invalid))
  },
)
