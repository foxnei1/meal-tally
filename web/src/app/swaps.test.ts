import { expect, it } from 'vitest'
import { calendar, initialSettings, menuRow } from './calendar'
import {
  baseMeal,
  choices,
  conflicts,
  diners,
  menuAt,
  nutrition,
  original,
  otherChanges,
  portionsFor,
  previewSwap,
  purchaseChanges,
  recipeIds,
  search,
  sourceFor,
  withSwap,
} from './swaps'
import { regenerate } from './regenerate'
import { checkedFor, reconcile, toggleItem } from './kitchen'
import { mealEnergy } from '../domain/nutrition/scaler'
import { catalog } from '../domain/catalog/generated'
import { rounded } from '../domain/nutrition/exact'

const today = '2026-06-16'
const shared = { day: 3, index: 0, slot: 2, source: 'household' }
const base = calendar(today).weeks[0]

it('uses all 48 recipes, searches their ingredients and agrees with the unscaled meal energy', () => {
  expect(recipeIds).toHaveLength(48)
  expect(search('greek', ' CHICKEN  QUINOA ')).toBe(true)
  expect(search('greek', 'quinoa salmon')).toBe(false)
  for (const id of recipeIds) {
    const meal = baseMeal(id)
    expect(nutrition(meal).energy).toBe(rounded(mealEnergy(catalog, meal)))
  }
})

it('swaps a shared dinner, recalculates other plates and checks, and restores the rotation', () => {
  const snapshot = structuredClone(base)
  const next = previewSwap(base, shared, 'greek')
  expect(base).toEqual(snapshot)
  expect(menuAt(base.week, shared)).toBe('salmon')
  expect(menuAt(next.week, shared)).toBe('greek')
  expect(next.status).toBe('optimal')
  expect(diners(next, shared)).toEqual(['A', 'B'])
  for (const id of ['A', 'B']) {
    expect(next.plans[id].targets).toEqual(base.plans[id].targets)
    expect(portionsFor(next, shared, id).recipe).toBe('greek')
  }
  expect(otherChanges(base, next, shared).length).toBeGreaterThan(0)
  const changes = purchaseChanges(base, next)
  expect(changes.find((c) => c.id === 'chicken')).toMatchObject({ before: { buy: 52 }, after: { buy: 68 } })
  expect(changes.find((c) => c.id === 'salmon')?.after).toBeUndefined()
  expect(next.prep.find((b) => b.day === 3)?.raw).toBe(15)
  const settings = withSwap(initialSettings, base, shared, 'greek')
  const current = calendar(today, settings)
  expect(current.weeks[0]).toEqual(next)
  expect(calendar('2026-07-07', settings).weeks[0].week.menu).toEqual(base.week.menu)
  const checked = toggleItem(toggleItem({}, base, 'chicken', true), base, 'egg', true)
  const updated = reconcile(checked, current)
  expect(updated.changed.map((c) => c.id)).toEqual(['chicken'])
  expect(Object.keys(checkedFor(next, updated.next))).toEqual(['egg'])
  const reset = withSwap(settings, next, shared, original(settings, next, shared))
  expect(reset.swaps).toEqual([])
  expect(calendar(today, reset).weeks[0]).toEqual(base)
})

it('preserves an independent selection and leaves everyone else on the shared dinner', () => {
  const settings = structuredClone(initialSettings)
  settings.home.offset = 0
  settings.home.sharing = 'independent'
  const start = calendar(today, settings).weeks[0]
  const personal = { ...shared, source: 'B' }
  expect(choices(start.week, 2)).toEqual(['household', 'B'])
  const next = previewSwap(start, personal, 'greek')
  expect(next.plans.A).toEqual(start.plans.A)
  expect(next.week.menu).toEqual(start.week.menu)
  expect(diners(next, personal)).toEqual(['B'])
  expect(next.groceries.chicken.buy).toBe(60)
  const saved = withSwap(settings, start, personal, 'greek')
  expect(calendar(today, saved).weeks[0]).toEqual(next)
  saved.home.sharing = 'dinner_only'
  const combined = calendar(today, saved).weeks[0]
  expect(sourceFor(combined.week, 2, 'B')).toBe('household')
  expect(sourceFor(combined.week, 0, 'B')).toBe('B')
  expect(() => previewSwap(combined, personal, 'greek')).toThrow()
  saved.home.sharing = 'independent'
  expect(menuAt(calendar(today, saved).weeks[0].week, personal)).toBe('greek')
})

it('keeps a fasting parent out of the exclusion check, honors a child conflict and never alters portions on failure', () => {
  const s = structuredClone(initialSettings)
  s.home.family = {
    'family-aa': {
      name: 'Eli',
      kind: 'child',
      ageBand: '6-12',
      quarters: 2,
      slots: [2],
      exclude: ['fish'],
    },
  }
  s.home.profiles.A.exclude = ['chicken']
  const monday = { ...shared, day: 1 }
  const start = regenerate(
    { settings: s, dates: calendar(today, s) },
    { scope: 'repair', week: 0, allowSeconds: true, keepSwaps: true, seed: 1 },
  ).dates.weeks[0]
  const people = diners(start, monday)
  expect(people).toEqual(['B', 'family-aa'])
  expect(conflicts(s.home, people, 'greek')).toEqual([])
  expect(conflicts(s.home, people, 'salmon')).toEqual(['Eli · Salmon fillet'])
  const trial = previewSwap(start, monday, 'salmon')
  expect(trial.status).toBe('infeasible')
  expect(trial.prep).toEqual([])
  expect(trial.groceries).toEqual({})
  const next = previewSwap(start, monday, 'greek')
  expect(next.status).not.toBe('infeasible')
  expect(portionsFor(next, monday, 'family-aa').quantities.chicken).toBe(3)
  expect(next.plans.A.targets[1]).toBe(0)
})

it('keeps multiple slots, dates and sources independent and rejects incompatible recipe slots', () => {
  expect(() => previewSwap(base, shared, 'berry')).toThrow(/recipe/)
  expect(() => withSwap(initialSettings, base, shared, 'berry')).toThrow(/recipe/)
  const edited = withSwap(initialSettings, base, shared, 'greek')
  const other = withSwap(edited, base, { ...shared, slot: 1 }, 'banana')
  const final = withSwap(other, base, shared, 'shrimp')
  expect(menuRow(final, 3, '2026-06-17', 'household').slice(1)).toEqual(['banana', 'shrimp'])
  expect(final.swaps.filter((s) => s.slot === 2)).toHaveLength(1)
  expect(menuRow(final, 3, '2026-06-18', 'household')).toEqual(base.week.menu[3])
  expect(menuRow(final, 3, '2026-06-17', 'B')).toEqual(menuRow(initialSettings, 3, '2026-06-17', 'B'))
})
