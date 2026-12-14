import { expect, it } from 'vitest'
import { calendar, initialSettings, updateExceptions } from './calendar'
import { regenerate, type RegenerateOptions } from './regenerate'
import { sample, recordFor, checked } from '../data/planRecord'
import { exportBackup, previewBackup } from '../domain/backups/backup'
import { catalog, type MealID } from '../domain/catalog/generated'
import { q, rounded } from '../domain/nutrition/exact'
import { mealEnergy } from '../domain/nutrition/scaler'
import { batch, excludedIngredient } from '../domain/nutrition/family'
import { original, withSwap } from './swaps'

const today = '2026-12-14'
const config: RegenerateOptions = {
  scope: 'rotation',
  week: 0,
  keepSwaps: true,
  allowSeconds: true,
  seed: 21,
}
function family() {
  const settings = structuredClone(initialSettings)
  const { A, B } = settings.home.profiles
  Object.assign(A, { maintenance: '1800', average: '1607.14' })
  Object.assign(B, { maintenance: '3518', average: '2288.29' })
  Object.assign(B.routine, { fast: 1, feast: 2, refeed: 6 })
  settings.home.family['family-0a'] = {
    name: 'Sam',
    kind: 'child',
    ageBand: '6-12',
    slots: [2],
    exclude: ['fish'],
    quarters: 2,
  }
  return { settings, dates: calendar(today, settings) }
}
it('fits widely separated daily targets without changing the other plate or feeding a fasting adult', async () => {
  const base = family()
  expect(base.dates.weeks.some((w) => w.status === 'infeasible')).toBe(true)
  const result = regenerate(base, config)
  expect(result.settings.home).toEqual(base.settings.home)
  expect(base.settings.generated).toBeUndefined()
  for (const week of result.dates.weeks) {
    expect(week.status).toBe('optimal')
    const { A, B } = week.plans
    if (A.status === 'infeasible' || B.status === 'infeasible') throw Error()
    expect(B.targets.slice(0, 3)).toEqual([2381, 0, 3518])
    expect(A.targets[6]).toBe(1800)
    expect(B.days[1]).toMatchObject({ meals: [], kcal: 0 })
    expect(B.schedule.meal_times[1]).toEqual([])
    expect(A.days.flatMap((d) => d.meals).every((s) => !s.count)).toBe(true)
    expect(B.days[2].meals.map((x) => x.recipe)).toEqual(A.days[2].meals.map((x) => x.recipe))
    expect(B.days[2].meals.filter((x) => x.count === 2)).toHaveLength(1)
    expect(B.days[2].meals[2].count).toBeUndefined()
    const doubled = B.days[2].meals.find((x) => x.count === 2)!
    for (const [id, line] of Object.entries(catalog.meals[doubled.recipe as MealID].lines)) {
      const amount = q(doubled.quantities[id]).div(2)
      if (typeof line === 'object') {
        expect(amount.gte(line.min) && amount.lte(line.max)).toBe(true)
        expect(amount.sub(line.min).div(line.step).d).toBe(1n)
      } else expect(amount.equals(line)).toBe(true)
    }
    expect(rounded(B.days[2].meals.reduce((s, m) => s.add(mealEnergy(catalog, m)), q(0)))).toBe(
      B.days[2].kcal,
    )
    expect(Math.abs(B.days[2].delta_kcal)).toBeLessThanOrEqual(15)
    for (const row of week.week.menu) expect(excludedIngredient(catalog, row[2], ['fish'])).toBeUndefined()
    const dinner = batch(catalog, week.week, week.plans, 1, 2, week.week.menu[1][2])
    expect(Object.keys(dinner.servings)).toEqual(['family-0a'])
    expect(
      week.prep
        .filter((b) => b.day === 1)
        .every((b) => Object.keys(b.portions).every((k) => k === 'family-0a')),
    ).toBe(true)
  }
  const plan = recordFor({ ...sample, settings: result.settings, configured: true }, 1)
  const restored = await previewBackup((await exportBackup(plan)).text, today)
  const id = Object.keys(restored.plan.settings.home.profiles).find(
    (id) => restored.plan.settings.home.profiles[id].name === 'Adult B',
  )!
  expect(restored.dates.weeks[0].plans[id]).toEqual(result.dates.weeks[0].plans.B)
  const later = calendar('2027-01-04', checked(JSON.parse(JSON.stringify(plan))).settings)
  expect(later.weeks.map((w) => w.week.menu)).toEqual(result.dates.weeks.map((w) => w.week.menu))
  const without = regenerate(result, { ...config, allowSeconds: false })
  expect(without.dates.weeks[0].status).toBe('infeasible')
  expect(without.dates.weeks[0].week.members.B.second).toBeUndefined()
})
it('keeps a regenerated week date-specific and separates pinned swaps from the underlying dishes', () => {
  const settings = structuredClone(initialSettings)
  const dates = calendar(today, settings)
  const selected = dates.weeks[1]
  const iso = selected.plans.A.dates[0]
  const base = {
    ...settings,
    swaps: [
      { source: 'household', day: iso, slot: 2, recipe: selected.week.menu[0][2] },
      {
        source: 'household',
        day: dates.weeks[0].plans.A.dates[0],
        slot: 2,
        recipe: dates.weeks[0].week.menu[0][2],
      },
    ],
  }
  const result = regenerate({ settings: base, dates }, { ...config, scope: 'week', week: 1 })
  expect(result.dates.weeks[0]).toEqual(dates.weeks[0])
  expect(result.dates.weeks[2]).toEqual(dates.weeks[2])
  expect(result.dates.weeks[1].week.menu).not.toEqual(selected.week.menu)
  expect(result.dates.weeks[1].week.menu[0][2]).toEqual(base.swaps[0].recipe)
  expect(calendar('2027-01-04', result.settings).weeks[1].week.menu).toEqual(selected.week.menu)
  const pick = { index: 1, source: 'household', day: 0, slot: 2 }
  const restored = withSwap(
    result.settings,
    result.dates.weeks[1],
    pick,
    original(result.settings, result.dates.weeks[1], pick),
  )
  expect(restored.swaps).toEqual([base.swaps[1]])
  expect(
    regenerate({ settings: base, dates }, { ...config, scope: 'week', week: 1, keepSwaps: false }).settings
      .swaps,
  ).toEqual([base.swaps[1]])
})
it('keeps existing recipes on a portion refresh and rejects invalid slot or member assignments', () => {
  const settings = structuredClone(initialSettings)
  const dates = calendar(today, settings)
  const result = regenerate({ settings, dates }, { ...config, scope: 'portions' })
  expect(result.dates).toEqual(dates)
  expect(result.settings.generated).toBeUndefined()
  const plan = recordFor({ ...sample, settings: regenerate({ settings, dates }, config).settings }, 1)
  const day = Object.values(plan.settings.generated!)[0]
  day.extra['adult-ff'] = 0
  expect(() => checked(plan)).toThrow()
  delete day.extra['adult-ff']
  day.rows.household[1] = day.rows.household[0]
  expect(() => checked(plan)).toThrow()
})
it('inherits a new Monday fast in weeks with separate eating windows and preserves intentional fast overrides', () => {
  const s = structuredClone(initialSettings),
    home = structuredClone(s.home)
  const old = s.home.profiles.B.routine
  s.exceptions['2026-12-13'] = { B: { ...old, window_start: '09:00' } }
  s.exceptions['2026-12-20'] = { B: { ...old, fast: 3, lastFast: 3 } }
  home.profiles.B.routine.fast = 1
  const overrides = updateExceptions(s, home)
  expect(overrides['2026-12-13'].B).toMatchObject({ fast: 1, window_start: '09:00' })
  expect(overrides['2026-12-20'].B?.fast).toBe(3)
})
it('supports dinner sharing with separate first meals and skips entirely excluded dinner options', () => {
  const settings = structuredClone(initialSettings)
  settings.home.sharing = 'dinner_only'
  settings.home.profiles.B.exclude = ['fish']
  const result = regenerate({ settings, dates: calendar(today, settings) }, config)
  for (const w of result.dates.weeks) {
    const b = w.plans.B
    expect(w.status).not.toBe('infeasible')
    if (b.status === 'infeasible') throw Error()
    for (const [i, d] of b.days.entries()) {
      expect(d.meals[2].recipe).toBe(w.week.menu[i][2])
      expect(d.meals[0].recipe).toBe(w.week.members.B.menu![i][0])
      for (const m of d.meals) expect(excludedIngredient(catalog, m.recipe, ['fish'])).toBeUndefined()
    }
  }
})
it('recalculates a second serving on the recurring menu while retaining the shared dinner and individual dishes', () => {
  const base = family()
  base.settings.home.sharing = 'dinner_only'
  base.dates = calendar(today, base.settings)
  const built = regenerate(base, config)
  const settings = structuredClone(built.settings)
  for (const day of Object.values(settings.generated!)) {
    day.extra = {}
    // A personal dinner is inactive when this adult joins the household for dinner.
    day.rows.B[2] = base.dates.weeks[0].week.menu[0][2]
  }
  const dates = calendar(today, settings)
  const refreshed = regenerate({ settings, dates }, { ...config, scope: 'portions' })
  expect(Object.keys(refreshed.settings.generated!).every((k) => k.startsWith('r'))).toBe(true)
  for (const [i, w] of refreshed.dates.weeks.entries()) {
    expect(w.status).toBe('optimal')
    expect(w.week.menu).toEqual(dates.weeks[i].week.menu)
    expect(w.week.members.B.menu).toEqual(dates.weeks[i].week.members.B.menu)
    expect(w.week.members.B.second?.[2]).toBeDefined()
  }
})
