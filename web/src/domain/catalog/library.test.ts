import { expect, it } from 'vitest'
import { calendar, initialSettings, type Settings } from '../../app/calendar'
import { regenerate } from '../../app/regenerate'
import { conflicts, previewSwap, recipeIds, search, withSwap } from '../../app/swaps'
import { snapshot } from '../../data/history'
import { checked, recordFor, sample } from '../../data/planRecord'
import { exportBackup, previewBackup } from '../backups/backup'
import { example, importRecipe } from './import'
import {
  compile,
  copyForm,
  emptyLibrary,
  issue,
  keepMembers,
  latest,
  methodFor,
  rate,
  saveRecipe,
  summary,
} from './library'

const root = 'dish-' + 'a'.repeat(24)
const one = root + '-v1',
  two = root + '-v2'
const today = '2026-06-16'
const form = importRecipe(example)
const child = 'family-' + 'b'.repeat(24)
const choice = { day: 2, slot: 2, source: 'household', index: 0 }

it('imports Recipe JSON-LD and scales mixed fractions and compatible units by the original batch yield', () => {
  const parsed = importRecipe(
    JSON.stringify({
      '@graph': [
        { '@type': 'WebPage' },
        {
          '@type': 'Recipe',
          name: 'Walnut snack',
          recipeYield: '2 servings',
          recipeCategory: 'Snack',
          recipeIngredient: ['1½ kg plain Greek yogurt', '1/2 lb walnuts', '1 tbsp olive oil'],
          recipeInstructions: [{ itemListElement: [{ text: 'Mix.' }, { text: 'Divide.' }] }],
        },
      ],
    }),
  )
  expect(parsed.directions).toBe('Mix.\nDivide.')
  expect(compile(parsed)).toMatchObject({ slot: 1, lines: { yogurt: 750, oil: '3/2' } })
  expect(compile(form).lines.yogurt).toBe(150)
  expect(importRecipe(JSON.stringify(form))).toEqual(form)
  expect(() => importRecipe('{')).toThrow(/JSON/)
  expect(() => importRecipe(JSON.stringify([{ ingredients: [] }, { ingredients: [] }]))).toThrow(
    /one recipe/,
  )
})
it('keeps unresolved imports out of menus and requires explicit measurements and compatible preparation states', () => {
  const unresolved = importRecipe(
    'Family breakfast\nServings: 2\n1 cup blueberries\n3 g unknown herb\n40 g cooked blueberries\nSteps\nMix.',
  )
  expect(unresolved.items.map((i) => [i.food, i.unit])).toEqual([
    [form.items[1].food, ''],
    ['', 'g'],
    ['', 'g'],
  ])
  expect(unresolved.items[0].amount).toBe('')
  expect(unresolved.items[0].original).toBe('1 cup blueberries')
  expect(issue(unresolved)).toMatch(/unit/)
  expect(issue({ ...unresolved, items: unresolved.items.slice(1) })).toMatch(/catalog/)
  const saved = saveRecipe(emptyLibrary, root, unresolved, false)
  expect(saved.drafts[root]).toEqual(unresolved)
  expect(latest(saved.editions).size).toBe(0)
  expect(() => saveRecipe(saved, root, unresolved, true)).toThrow()
  expect(saveRecipe(saved, root, form, true).drafts).toEqual({})
  expect(issue({ ...form, items: [...form.items, form.items[0]] })).toMatch(/Combine/)
  expect(issue({ ...form, directions: '' })).toMatch(/steps/)
  expect(issue({ ...form, serves: '0' })).toMatch(/servings/)
})
it('lets a household adapt all starter dishes and rejects grids that the planner cannot scale', () => {
  expect(recipeIds.map((key) => [key, issue(copyForm(key))]).filter(([, message]) => message)).toEqual([])
  const row = { ...form.items[0], role: 'protein_lever' as const, min: '200', max: '400', step: '50' }
  expect(compile({ ...form, items: [row] }).lines.yogurt).toMatchObject({
    min: 100,
    max: 200,
    base: 150,
    step: 25,
  })
  expect(issue({ ...form, items: [{ ...row, step: '75' }] })).toMatch(/range/)
  expect(issue({ ...form, items: [{ ...row, step: '1' }] })).toMatch(/combinations/)
})
it('counts one vote per diner across revisions and drops cleared or removed members', () => {
  const lib = saveRecipe(emptyLibrary, root, form, true)
  expect(summary(lib, one)).toEqual({ count: 0, average: null })
  const rated = rate(rate(lib, one, 'A', 2), two, 'A', 4)
  expect(summary(rated, one)).toEqual({ count: 1, average: 4 })
  const family = rate(rated, one, child, 5)
  expect(summary(family, two)).toEqual({ count: 2, average: 4.5 })
  expect(keepMembers(family, ['A'])).toEqual(rated)
  expect(rate(family, two, child, 0)).toEqual(rated)
  expect(() => rate(rated, two, 'A', 6)).toThrow()
  expect(() => recordFor({ ...sample, settings: { ...initialSettings, library: family } }, 1)).toThrow(
    /member/,
  )
  const home = structuredClone(initialSettings.home)
  home.family[child] = {
    kind: 'child',
    ageBand: '6-12',
    name: 'Sam',
    slots: [1],
    exclude: ['yogurt'],
    quarters: 3,
  }
  expect(conflicts(home, [child], one, lib.editions)[0]).toMatch(/Sam/)
  expect(
    recordFor({ ...sample, settings: { ...initialSettings, home, library: family } }, 1).settings.library,
  ).toEqual(family)
})
it('freezes custom portions and directions in saved weeks, with member remapping on restore', async () => {
  const base = calendar(today).weeks[0].week.menu[2][2]
  const first = { ...copyForm(base), name: 'Garden dinner', directions: 'Original steps.' }
  const lib = saveRecipe(emptyLibrary, root, first, true)
  const settings = { ...initialSettings, library: lib }
  const data = calendar(today, settings).weeks[0]
  const scheduled = previewSwap(data, choice, one)
  expect(scheduled.status).toBe('optimal')
  const updated = saveRecipe(
    rate(lib, one, 'A', 5),
    root,
    { ...first, name: 'Revised dinner', directions: 'New steps.' },
    true,
  )
  const next = { ...withSwap(settings, data, choice, one), library: updated }
  const plan = { ...sample, configured: true, settings: next, revision: 3 }
  expect(search(two, 'revised', updated.editions)).toBe(true)
  expect(latest(updated.editions).get(root)).toBe(two)
  const pinned = calendar(today, next).weeks[0]
  expect(pinned.week.menu[2][2]).toBe(one)
  expect(pinned.plans).toEqual(scheduled.plans)
  const row = snapshot(plan, pinned, 3)
  expect(row.editions).toEqual({ [one]: first })
  const saved = { ...plan, history: [row] }
  const record = recordFor(saved)
  expect(() => checked({ ...record, settings: { ...next, library: emptyLibrary } })).toThrow()
  expect(() => checked({ ...record, history: [{ ...row, editions: undefined }] })).toThrow()
  const { text } = await exportBackup(saved)
  const { plan: restored, dates } = await previewBackup(text, today)
  expect(restored.settings.library?.ratings[root]).toEqual({ [restored.settings.home.lead]: 5 })
  expect(dates.weeks[0].week.menu[2][2]).toBe(one)
  expect(methodFor(one, restored.history![0].editions).steps[0].text).toBe('Original steps.')
}, 15000)
it('offers only approved versions and honors the option to ignore ratings', () => {
  let library = emptyLibrary
  for (const [i, key] of recipeIds.filter((key) => copyForm(key).tier === 'C').entries()) {
    const id = 'dish-' + String(i).padStart(24, '0')
    const dish = copyForm(key)
    library = saveRecipe(
      saveRecipe(library, id, dish, true),
      id,
      { ...dish, name: 'Our ' + dish.name },
      true,
    )
    library = saveRecipe(library, id, { ...dish, name: 'Draft' }, false)
  }
  const settings: Settings = { ...initialSettings, library }
  const dates = calendar(today, settings)
  const options = {
    scope: 'week' as const,
    week: 0,
    keepSwaps: false,
    allowSeconds: true,
    useRatings: false,
    seed: 8,
  }
  const generated = regenerate({ settings, dates }, options).dates.weeks[0].week.menu
  const custom = generated.flat().filter((id) => id.startsWith('dish-'))
  expect(custom.length).toBeGreaterThan(0)
  expect(custom.every((id) => id.endsWith('-v2'))).toBe(true)
  const rated = rate(library, custom[0], 'A', 1)
  expect(
    regenerate({ settings: { ...settings, library: rated }, dates }, options).dates.weeks[0].week.menu,
  ).toEqual(generated)
}, 15000)
