// @vitest-environment jsdom
import { it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { calendar, initialSettings } from '../../app/calendar'
import { bagTime } from '../../app/kitchen'
import { batch } from '../../domain/nutrition/family'
import { catalogFor, copyForm, emptyLibrary, emptyItem, saveRecipe } from '../../domain/catalog/library'
import { BatchTable } from './BatchTable'

it('summarizes each ingredient in a mixed dinner and labels a family-only snack', () => {
  const settings = structuredClone(initialSettings)
  const root = 'dish-' + 'a'.repeat(24)
  const form = copyForm('greek')
  form.items.push({ ...emptyItem(), food: 'salmon', amount: '1', unit: 'oz' })
  settings.library = saveRecipe(emptyLibrary, root, form, true)
  const recipe = root + '-v1'
  settings.home.family['family-aa'] = {
    name: 'Sam',
    kind: 'child',
    ageBand: '6-12',
    slots: [1, 2],
    exclude: [],
    quarters: 2,
  }
  settings.swaps = [{ day: '2026-06-14', source: 'household', slot: 2, recipe }]
  const data = calendar('2026-06-16', settings).weeks[0]
  const meal = batch(catalogFor(data.week.editions), data.week, data.plans, 0, 2, recipe)
  const view = render(<BatchTable day={0} data={data} meal={meal} recipe={recipe} member="A" />)
  const text = view.container.querySelector('.batch-note')!.textContent
  expect(text).toMatch(/19 oz raw chicken/i)
  expect(text).toMatch(/3.5 oz raw .*salmon/i)
  view.unmount()
  expect(
    bagTime(data, { ...data.prep[0], recipe: data.week.menu[0][1], portions: { 'family-aa': 1 } }),
  ).toBe('Family snack')
})
