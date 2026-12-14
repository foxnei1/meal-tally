import { expect, it } from 'vitest'
import { calendar, initialSettings } from './calendar'
import { asMember, profilePreview, sampleHome, validateHome } from './household'
import { regenerate } from './regenerate'
import { catalog, type MealID } from '../domain/catalog/generated'
import { reviewMessages } from '../features/planner/review'

it('applies only the active calorie and protein modes and reports the exact floors', () => {
  const p = structuredClone(sampleHome.profiles.B)
  expect(profilePreview({ ...p, age: '16', factor: '', rate: '-1' })).toMatchObject({
    energy: { budget: 15400 },
  })
  const adult = {
    ...p,
    age: '40',
    source: 'estimate' as const,
    height: '72',
    weight: '204',
    activity: '1.55' as const,
    goal: 'loss_rate' as const,
    rate: '1.4',
    proteinMode: 'weight' as const,
    goalWeight: '180',
    factor: '0.7',
  }
  const result = profilePreview(adult)
  expect(result).toMatchObject({ protein_floor_mg: 126000, fiber_floor_mg: 25000 })
  expect(asMember(adult)).not.toHaveProperty('average')
  expect(asMember(adult)).not.toHaveProperty('tdee')
  expect(profilePreview({ ...adult, age: '17' }).error).toContain('18')
  expect(profilePreview({ ...adult, rate: '9' }).error).toContain('weekly')
  expect(profilePreview({ ...adult, routine: { ...adult.routine, fast: 2 } }).error).toContain('Tuesday')
  expect(() => validateHome({ ...sampleHome, profiles: { A: p, B: p } })).toThrow(/different display names/)
})

it('uses the lead’s menu on shared slots and honors personal meals and bagging', () => {
  const settings = structuredClone(initialSettings)
  settings.home.lead = 'B'
  settings.home.sharing = 'dinner_only'
  settings.home.bagging = 'individual'
  const { weeks } = calendar('2026-06-16', settings)
  const w = weeks.find((w) => w.status === 'optimal')!
  const { A, B } = w.plans
  if (A.status === 'infeasible' || B.status === 'infeasible') throw Error()
  expect(A.days[0].meals[0].recipe).toBe(w.week.members.A.menu![0][0])
  expect(A.days[0].meals[2].recipe).toBe(B.days[0].meals[2].recipe)
  expect(B.days[0].meals.map((m) => m.recipe)).toEqual(w.week.menu[0])
  expect(w.week.bagging).toBe('individual')
})

it('checks both adults before offering replacements and keeps the original rotation intact', () => {
  const settings = structuredClone(initialSettings)
  settings.home.profiles.A.exclude = ['fish']
  const before = calendar('2026-06-16', settings)
  expect(before.weeks[0].status).toBe('infeasible')
  const preview = regenerate(
    { settings, dates: before },
    { scope: 'repair', week: 0, allowSeconds: true, keepSwaps: true, seed: 1 },
  )
  expect(preview.dates.weeks[0].week.menu).not.toEqual(before.weeks[0].week.menu)
  expect(settings.menu).toEqual(initialSettings.menu)
  expect(settings.generated).toBeUndefined()
  for (const w of calendar('2026-06-16', preview.settings).weeks) {
    expect(w.status).toBe('optimal')
    const p = w.plans.A
    if (p.status === 'infeasible') throw Error()
    for (const day of p.days)
      for (const meal of day.meals) {
        expect(Object.keys(catalog.meals[meal.recipe as MealID].lines)).not.toContain('salmon')
      }
  }
})

it('shows both warning stages with names, dates and thresholds before confirmation', () => {
  const settings = structuredClone(initialSettings)
  Object.assign(settings.home.profiles.A, {
    source: 'estimate',
    age: '36',
    height: '68',
    weight: '160',
    average: '1150',
  })
  const plan = calendar('2026-06-16', settings).weeks[0].plans.A
  const text = reviewMessages({ A: plan }, { A: 'River', B: 'Lee' }).join(' ')
  expect(text).toContain('River')
  expect(text).toContain('2026-06-15')
  expect(text).toContain('1,200 kcal/day')
  expect(text).toContain('Implied weekly loss')
})
