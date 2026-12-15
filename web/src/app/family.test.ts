import { it, expect } from 'vitest'
import { calendar, initialSettings } from './calendar'
import { newProfile, validateHome } from './household'
import { regenerate } from './regenerate'
import { batch } from '../domain/nutrition/family'
import { solve } from '../domain/nutrition/household'
import { catalog } from '../domain/catalog/generated'
import { q } from '../domain/nutrition/exact'
import type { Diner } from '../domain/nutrition/types'

function child(): Diner {
  return { name: 'Casey', kind: 'child', ageBand: '6-12', quarters: 2, slots: [2], exclude: [] }
}
const today = '2026-06-16'
it('adds dinner servings without changing either existing measured plate or including children in the solver', () => {
  const settings = structuredClone(initialSettings)
  const baseline = calendar(today).weeks[0]
  settings.home.family = {
    'family-ab': child(),
    'family-cd': { name: 'Morgan', kind: 'adult', ageBand: null, slots: [2], exclude: [], quarters: 4 },
  }
  const w = calendar(today, settings).weeks[0]
  expect(w.plans).toEqual(baseline.plans)
  const cooked = batch(catalog, w.week, w.plans, 2, 2, 'greek')
  expect(cooked.measured.A.quantities.chicken).toBe(6)
  expect(cooked.measured.B.quantities.chicken).toBe(8)
  expect(cooked.bowl.chicken).toBe(9)
  expect(cooked.total.chicken).toBe(23)
  expect(cooked.total.quinoa).toBe(950)
  expect(batch(catalog, w.week, w.plans, 2, 1, 'oat_snack').family).toEqual({})
  const result = solve(catalog, w.week)
  const bags = result.bags.filter((b) => b.recipe === 'greek')
  expect(bags).toHaveLength(1)
  expect(bags[0].raw).toBe(29)
  expect(bags[0].portions).toEqual({ A: 6, B: 8, 'family-ab': 3, 'family-cd': 6 })
  expect(q(result.groceries.quinoa.shares['family-ab']).gte(100)).toBe(true)
  const split = solve(catalog, { ...w.week, bagging: 'individual' })
  expect(split.bags.filter((b) => b.recipe === 'greek')).toHaveLength(4)
})

it('handles a single parent fast with family dinner and a third planned adult with a custom time', () => {
  const settings = structuredClone(initialSettings)
  delete settings.home.profiles.B
  settings.home.family = { 'family-ab': child() }
  const one = calendar(today, settings).weeks[0]
  expect(one.plans.A.targets[1]).toBe(0)
  expect(one.prep.find((b) => b.day === 1)?.portions).toEqual({ 'family-ab': 3 })
  expect(batch(catalog, one.week, one.plans, 1, 2, 'pepper').total.steak).toBe(3)
  settings.home.profiles.B = newProfile('Blair')
  settings.home.profiles['adult-ac'] = newProfile('Lee')
  settings.home.lead = 'adult-ac'
  const third = settings.home.profiles['adult-ac'].routine
  expect(third.refeed).toBeNull()
  third.refeed = 2 // Keep Tuesday’s original higher target for this bag comparison.
  third.daily_18_6 = true
  third.window_start = '10:30'
  const three = calendar(today, settings).weeks[0]
  const bags = three.prep.filter((b) => b.recipe === 'greek')
  expect(bags).toHaveLength(2)
  expect(bags.find((b) => 'family-ab' in b.portions)?.portions).toEqual({ 'adult-ac': 8, 'family-ab': 3 })
  expect(Object.keys(three.plans)).toHaveLength(3)
})

it('blocks a child exclusion even when the only adult is fasting and checks menu suggestions', () => {
  const settings = structuredClone(initialSettings)
  delete settings.home.profiles.B
  settings.home.family = { 'family-ab': { ...child(), exclude: ['steak'] } }
  const dates = calendar(today, settings)
  const w = dates.weeks[0]
  expect(w.status).toBe('infeasible')
  expect(w.conflicts).toContainEqual({ id: 'family-ab', day: 1, slot: 2, ingredient: 'steak' })
  expect(w.prep).toEqual([])
  const { dates: result } = regenerate(
    { settings, dates },
    { scope: 'repair', week: 0, allowSeconds: true, keepSwaps: true, seed: 1 },
  )
  expect(result.weeks.flatMap((w) => w.conflicts)).toEqual([])
  expect(() => batch(catalog, w.week, w.plans, 1, 2, 'pepper')).toThrow('EXCLUSION_CONFLICT')
})

it('rejects invalid family profiles and never assigns a child as lead', () => {
  const home = structuredClone(initialSettings.home)
  home.family = { 'family-ab': { ...child(), ageBand: null } }
  expect(() => validateHome(home)).toThrow(/age group/)
  home.family['family-ab'] = child()
  expect(() => validateHome({ ...home, lead: 'family-ab' })).toThrow(/lead/)
  home.family['family-ab'].slots = []
  expect(() => validateHome(home)).toThrow(/shared meal/)
  home.family['family-ab'] = { ...child(), name: 'Adult A' }
  expect(() => validateHome(home)).toThrow(/different display names/)
})
