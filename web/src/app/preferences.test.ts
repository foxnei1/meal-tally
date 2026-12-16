import { expect, it } from 'vitest'
import { copyForm, emptyLibrary, rate, saveRecipe } from '../domain/catalog/library'
import { calendar, initialSettings, type Settings } from './calendar'
import { regenerate, type RegenerateOptions } from './regenerate'
import {
  match,
  mealsOn,
  preference,
  remember,
  swapRanking,
  swapStatus,
  canSuggest,
  type History,
} from './preferences'
import { previewSwap } from './swaps'

const today = '2026-12-14'
const config: RegenerateOptions = { scope: 'week', week: 0, keepSwaps: true, allowSeconds: true, seed: 21 }
function family() {
  const settings = structuredClone(initialSettings)
  settings.home.family['family-0a'] = {
    name: 'Sam',
    kind: 'child',
    ageBand: '6-12',
    slots: [2],
    exclude: ['fish'],
    quarters: 2,
  }
  settings.library = {
    ...emptyLibrary,
    ratings: {
      greek: { A: 5, B: 5, 'family-0a': 5 },
      salmon: { A: 5, B: 5, 'family-0a': 5 },
      banana: { B: 5, A: 1 },
      shawarma: { A: 1, B: 5 },
      tortilla: { A: 5, B: 5 },
      brunch: { A: 5, B: 1 },
    },
  }
  return settings
}
function build(settings: Settings, options: Partial<RegenerateOptions> = {}) {
  return regenerate({ settings, dates: calendar(today, settings) }, { ...config, ...options })
}
it('counts only submitted votes, favors agreement and treats a low vote as a preference', () => {
  const { library } = family()
  expect(preference(library, 'banana', ['A', 'B', 'family-0a'])).toMatchObject({
    average: 3,
    count: 2,
    mixed: true,
  })
  expect(preference(library, 'banana', ['A', 'B']).score).toBeLessThan(
    preference(library, 'steak', ['A', 'B']).score,
  )
  expect(preference(library, 'banana', ['B']).score).toBeGreaterThan(0)
  expect(preference(library, 'banana', [])).toMatchObject({ count: 0, average: null, score: 0 })
})
it('uses favorites, lets the eating partner have a split favorite on a fast day and respects a child’s exclusion', () => {
  const settings = family()
  const saved = structuredClone(settings)
  const { dates } = build(settings)
  const first = dates.weeks[0]
  expect(first.status).toBe('optimal')
  expect(first.week.menu[0][0]).toBe('tortilla')
  expect(first.week.menu[0][2]).toBe('greek')
  expect(first.week.menu[1].slice(1)).toEqual(['banana', 'shawarma'])
  expect(mealsOn(first, 1).map((m) => m.people)).toEqual([['B'], ['B'], ['B', 'family-0a']])
  expect(first.week.menu.flat()).not.toContain('salmon')
  expect(first.week.menu.filter((row) => row[2] === 'greek')).toHaveLength(1)
  expect(settings).toEqual(saved)
  const off = build(settings, { useRatings: false }).dates.weeks[0].week.menu
  expect(off).not.toEqual(first.week.menu)
  expect(build({ ...settings, library: emptyLibrary }).dates.weeks[0].week.menu).toEqual(off)
  expect(build(settings, { scope: 'portions' }).dates.weeks[0].week.menu).toEqual(
    calendar(today, settings).weeks[0].week.menu,
  )
}, 15000)
it('ranks dated fast exceptions separately from the repeating menu', () => {
  const settings = family()
  const start = '2026-12-13'
  settings.exceptions[start] = { A: { ...settings.home.profiles.A.routine, fast: 0 } }
  const result = build(settings, { scope: 'rotation' })
  expect(result.dates.weeks[0].week.menu[0][1]).toBe('banana')
  expect(result.dates.weeks[0].week.menu[1][1]).not.toBe('banana')
  const later = calendar('2027-01-04', result.settings).weeks[0]
  expect(later.week.menu[0][1]).not.toBe('banana')
  expect(later.week.menu[1][1]).toBe('banana')
})
it('scores personal meals separately and counts each person at the shared dinner once', () => {
  const s = family()
  s.home.sharing = 'dinner_only'
  const shared = build(s).dates.weeks[0]
  expect(shared.week.members.B.menu![0][1]).toBe('banana')
  expect(shared.week.menu[0][1]).not.toBe('banana')
  expect(
    mealsOn(shared, 0)
      .filter((m) => m.slot === 2)
      .map((m) => m.people),
  ).toEqual([['A', 'B', 'family-0a']])
  s.home.sharing = 'independent'
  const separate = build(s).dates.weeks[0]
  expect(
    mealsOn(separate, 0)
      .filter((m) => m.slot === 2)
      .map((m) => m.people),
  ).toEqual([['A', 'family-0a'], ['B']])
  expect(separate.week.members.B.menu![0][2]).toBe('shawarma')
})
it('gives an unrated import a chance and tracks variety and votes across its versions for overlapping diners only', () => {
  const root = 'dish-' + 'a'.repeat(24)
  const form = copyForm('banana')
  const first = saveRecipe(emptyLibrary, root, form, true)
  const library = saveRecipe(first, root, { ...form, name: 'Our snack' }, true)
  const key = root + '-v2'
  const s = { ...structuredClone(initialSettings), library }
  const week = build(s).dates.weeks[0]
  expect(week.week.menu.flat()).toContain(key)
  expect(week.week.menu.flat()).not.toContain(root + '-v1')
  const history: History = new Map()
  const meal = { key, day: 2, people: ['A'] }
  expect(match(library, meal, history)).toMatchObject({ discovery: true, count: 0 })
  remember(history, { ...meal, day: 1, key: root + '-v1' })
  const rated = rate(library, root + '-v1', 'A', 5)
  expect(match(rated, meal, history)).toMatchObject({
    repeats: 1,
    average: 5,
    discovery: false,
    adjacent: true,
  })
  expect(match(rated, meal, history).score).toBeLessThan(0)
  expect(match(rated, { ...meal, people: ['B'] }, history)).toMatchObject({
    discovery: true,
    count: 0,
    repeats: 0,
  })
  expect(match(rated, { ...meal, day: 10 }, history).score).toBeGreaterThan(0)
})
it('protects fixed breakfast and a pinned dinner from low votes during week generation', () => {
  const s = family()
  s.home.sharing = 'dinner_only'
  s.home.profiles.A.routine.breakfast = { recipe: 'raspberry', quarters: 4, time: '08:00' }
  const root = 'dish-' + 'b'.repeat(24)
  const dish = copyForm('greek')
  const v1 = saveRecipe(s.library!, root, dish, true)
  s.library = rate(rate(saveRecipe(v1, root, dish, true), root + '-v2', 'B', 1), 'raspberry', 'A', 1)
  s.swaps = [{ day: '2026-12-13', source: 'household', slot: 2, recipe: root + '-v1' }]
  const w = build(s).dates.weeks[0]
  expect(w.status).toBe('optimal')
  expect(w.week.menu[0][2]).toBe(root + '-v1')
  if (w.plans.B.status === 'infeasible') throw Error()
  expect(w.plans.B.days[0].meals[2].recipe).toBe(root + '-v1')
  expect(mealsOn(w, 2)[0]).toMatchObject({ slot: 3, key: 'raspberry', people: ['A'] })
})
it('checks actual weekly feasibility even for a highly rated swap', () => {
  const s = family()
  const w = build(s).dates.weeks[0]
  const choice = { index: 0, source: 'household', slot: 2, day: 1 }
  const ranked = swapRanking(w, choice, s.library)
  expect(ranked[0]).toMatchObject({ key: 'salmon', match: { count: 2, average: 5 } })
  expect(canSuggest(swapStatus(previewSwap(w, choice, ranked[0].key), w))).toBe(false)
  expect(ranked.some(({ key }) => canSuggest(swapStatus(previewSwap(w, choice, key), w)))).toBe(true)
  expect(ranked.some(({ key }) => key === w.week.menu[1][2])).toBe(false)
  expect(ranked.find(({ key }) => key === 'greek')!.match.repeats).toBe(1)
})
