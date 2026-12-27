import { expect, it } from 'vitest'
import { calendar, initialSettings, plannedGap, withSchedule, updateExceptions } from './calendar'
import { regenerate } from './regenerate'
import { swapStatus, canSuggest } from './preferences'
import { previewSwap } from './swaps'
import { dayType, mealCalories, hours, limitSummary } from './sample'
import { estimate } from '../domain/nutrition/tdee'
import { allocate } from '../domain/nutrition/zigzag'
import { preview } from '../domain/nutrition/schedule'
import { dayOptions, mealChoices, mealEnergy } from '../domain/nutrition/scaler'
import { catalog } from '../domain/catalog/generated'
import { batch } from '../domain/nutrition/family'
import { q } from '../domain/nutrition/exact'
import { asMember, newProfile } from './household'
import { reviewMessages } from '../features/planner/review'
import { exportBackup, previewBackup } from '../domain/backups/backup'
import { snapshot } from '../data/history'
import { recordFor, sample, checked } from '../data/planRecord'
import type { Goal } from '../domain/nutrition/types'

const today = '2026-12-14'
const breakfast = { time: '08:00', recipe: 'raspberry', quarters: 4 }
const limits = { enabled: true, meal: '1000', snack: '500' }
function family(goal: Goal = 'loss_rate') {
  const settings = structuredClone(initialSettings)
  const { A, B } = settings.home.profiles
  Object.assign(A, { maintenance: '1800', average: '1607.14' })
  Object.assign(B, { goal, maintenance: '2788.29', average: '2288.29', rate: '1', limits })
  Object.assign(B.routine, { fast: 1, feast: null, refeed: null })
  settings.home.family['family-0a'] = {
    name: 'Sam',
    kind: 'child',
    ageBand: '6-12',
    slots: [2],
    exclude: ['fish'],
    quarters: 2,
  }
  return settings
}
function generate(settings = family()) {
  return regenerate(
    { settings, dates: calendar(today, settings) },
    { scope: 'rotation', week: 0, keepSwaps: true, allowSeconds: true, seed: 21 },
  )
}

it('repairs a changed 14,456 kcal target without relaxing the meal caps or wiping compatible swaps', () => {
  const previous = family()
  Object.assign(previous.home.profiles.B, {
    maintenance: '2000',
    proteinMode: 'grams',
    protein: '126',
    fiber: '25',
  })
  const config = { scope: 'rotation' as const, week: 0, allowSeconds: true, keepSwaps: true, seed: 1 }
  const old = regenerate({ settings: previous, dates: calendar(today, previous) }, config)
  const settings = structuredClone(old.settings)
  settings.home.profiles.B.maintenance = '2565.14'
  const dates = calendar(today, settings)
  const first = dates.weeks[0]
  expect(first.plans.B.targets).toEqual([2410, 0, 2410, 2409, 2409, 2409, 2409])
  expect(first.plans.B).toMatchObject({
    status: 'infeasible',
    reason: { code: 'MEAL_LIMIT', day: 0, maximum_kcal: 2263 },
  })
  expect(reviewMessages({ B: first.plans.B }, { B: 'Blair' })[0]).toMatch(/2,263 kcal.*2,410 kcal/)
  const repair = { ...config, scope: 'repair' as const }
  const before = structuredClone(settings)
  const fixed = regenerate({ settings, dates }, repair)
  expect(settings).toEqual(before)
  for (const w of fixed.dates.weeks) {
    expect(w.status).toBe('optimal')
    const p = w.plans.B
    expect(p.energy.budget).toBe(14456)
    if (p.status === 'infeasible') throw Error()
    expect(p.days[1].meals).toEqual([])
    for (const d of p.days) {
      expect(Math.abs(d.delta_kcal)).toBeLessThanOrEqual(15)
      d.meals.forEach((m, i) => expect(mealEnergy(catalog, m).lte(i === 1 ? 500 : 1000)).toBe(true))
    }
  }
  const locked = first.week.menu[0].map((recipe, slot) => ({
    day: first.plans.B.dates[0],
    slot,
    source: 'household',
    recipe,
  }))
  const other = {
    day: first.plans.B.dates[2],
    slot: 2,
    source: 'household',
    recipe: fixed.dates.weeks[0].week.menu[2][2],
  }
  settings.swaps = [...locked, other]
  const pinned = { settings, dates: calendar(today, settings) }
  expect(regenerate(pinned, repair).dates.weeks[0].status).toBe('infeasible')
  const retry = regenerate(pinned, { ...repair, replaceConflictingSwaps: true })
  expect(retry.dates.weeks[0].status).toBe('optimal')
  expect(retry.settings.swaps).toContainEqual(other)
  expect(retry.settings.swaps!.some((s) => s.day === locked[0].day)).toBe(true)
  expect(settings.swaps).toEqual([...locked, other])
  expect(calendar(today, retry.settings)).toEqual(retry.dates)
}, 15000)

it('spreads calories evenly without refeed, preserves the original goal and applies limits to only one adult', () => {
  const { settings, dates } = generate()
  const b = settings.home.profiles.B
  expect(newProfile('Lee').routine.refeed).toBeNull()
  expect(allocate(asMember(b), estimate(asMember(b)))).toEqual([2670, 0, 2670, 2670, 2670, 2669, 2669])
  for (const week of dates.weeks) {
    const { A, B } = week.plans
    expect(week.status).toBe('optimal')
    expect(A.limits).toBeUndefined()
    expect(dayType(week.week.members.B, 2)).toBe('Standard')
    if (B.status === 'infeasible') throw Error()
    expect(B.energy.budget).toBe(16018)
    expect(B.weekly_kcal).toBeLessThanOrEqual(15000)
    expect(B.weekly_kcal).toBeGreaterThanOrEqual(14700)
    expect(B.delta_kcal).toBe(B.weekly_kcal - 16018)
    expect(B.warnings.some((w) => w.code === 'LIMIT_SHORTFALL')).toBe(false)
    expect(B.schedule.fast_interval?.minutes).toBe(42 * 60)
    expect(B.days[1].meals).toEqual([])
    for (const d of B.days) {
      if (!d.kcal) continue
      expect(d.protein_mg).toBeGreaterThanOrEqual(B.protein_floor_mg)
      expect(d.fiber_mg).toBeGreaterThanOrEqual(B.fiber_floor_mg)
      expect(mealCalories(d).reduce((s, n) => s + n, 0)).toBe(d.kcal)
      d.meals.forEach((m, i) => expect(mealEnergy(catalog, m).lte(i === 1 ? 500 : 1000)).toBe(true))
    }
    const stricter = structuredClone(week)
    stricter.week.members.B.limits!.snack = 460
    const next = week.week.menu[2][1] === 'orange_crunch' ? 'oat_snack' : 'orange_crunch'
    const blocked = previewSwap(stricter, { day: 2, index: 0, source: 'household', slot: 1 }, next)
    expect(blocked.status).toBe('infeasible')
    expect(limitSummary(B)).toContain('kcal below the weekly goal')
    expect(swapStatus(week)).toBe('Within meal limits')
    expect(canSuggest(swapStatus(blocked, week))).toBe(false)
  }
}, 15000)

it.each([
  ['oat_snack', 'oats', 50, 464.32, 578.02],
  ['orange_crunch', 'date', 30, 478.05, 505.75],
] as const)('uses a smaller %s only when the regular portion cannot fit', (id, food, base, small, regular) => {
  const p = calendar(today).weeks[0].plans.A
  const row = ['berry', id, 'lemon']
  const options = (snack: number, second?: 1) => {
    const targets = {
      ...p,
      targets: [1950],
      limits: { meal: 1000, snack },
      protein_floor_mg: 90000,
      fiber_floor_mg: 18000,
    }
    return dayOptions(catalog, row, targets, 0, false, false, second)
  }
  expect(mealChoices(catalog, id)[0].kcal).toBeCloseTo(regular)
  expect(mealChoices(catalog, id, 500)[0].kcal).toBeCloseTo(small)
  for (const [limit, amount] of [[500, 20], [Math.ceil(regular), base]]) {
    const result = options(limit)
    if (!('bands' in result)) throw Error('Expected a feasible snack')
    expect(result.bands[0].size).toBeGreaterThan(0)
    for (const { day } of result.bands[0].values()) {
      const snack = day.meals[1]
      expect(snack.quantities[food]).toBe(amount)
      expect(mealEnergy(catalog, snack).lte(limit)).toBe(true)
    }
  }
  expect(options(Math.floor(small))).toMatchObject({
    failure: { code: 'MEAL_LIMIT', slot: 1, minimum_kcal: Math.ceil(small) },
  })
  expect(options(500, 1)).toMatchObject({
    failure: { code: 'MEAL_LIMIT', slot: 1, minimum_kcal: Math.ceil(2 * small) },
  })
})

it.each(['maintain', 'gain_rate', 'manual_average'] as const)(
  'alerts on a capped %s plan and leaves targets untouched',
  (goal) => {
    const { dates } = generate(family(goal))
    const p = dates.weeks[0].plans.B
    expect(swapStatus(dates.weeks[0])).toBe('Review')
    expect(swapStatus(dates.weeks[0], dates.weeks[0])).toBe('Check warnings')
    expect(p.status).toBe('optimal')
    expect(p.warnings).toContainEqual(
      expect.objectContaining({ code: 'LIMIT_SHORTFALL', threshold: p.energy.budget }),
    )
    expect(reviewMessages({ B: p }, { B: 'Blair' }).join(' ')).toContain('below goal')
  },
  15000,
)

it('keeps small weekly gaps quiet and flags a capped custom goal only beyond 105 kcal', () => {
  const base = family('manual_average')
  const profile = base.home.profiles.B
  Object.assign(profile, { maintenance: '2500', average: '2000' })
  profile.routine.feast = 6
  const { settings, dates } = generate(base)
  const original = dates.weeks[0].plans.B
  if (original.status === 'infeasible') throw Error()
  // Move only the feast target. Above the sitting limits the available
  // portions stay fixed, so the exact warning boundary is testable.
  for (const gap of [10, 105, 106]) {
    const edited = structuredClone(settings)
    const budget = original.weekly_kcal + gap
    Object.assign(edited.home.profiles.B, {
      average: (budget / 7).toFixed(2),
      maintenance: String(2500 + budget - original.energy.budget),
    })
    const week = calendar(today, edited).weeks[0]
    const p = week.plans.B
    expect(p).toMatchObject({ status: 'optimal', delta_kcal: -gap, weekly_kcal: original.weekly_kcal })
    expect(limitSummary(p)).toContain('1,000 kcal per meal and 500 per snack')
    const messages = reviewMessages({ B: p }, { B: 'Blair' })
    if (gap === 106) {
      expect(messages.join(' ')).toContain('106 kcal below goal')
      expect(swapStatus(week)).toBe('Review')
    } else {
      expect(messages).toEqual([])
      expect(limitSummary(p)).not.toContain('below')
      expect(swapStatus(week)).toBe('Fits targets')
    }
  }
})

it('enforces the whole plate ceiling on repeat servings and rejects invalid limits', () => {
  const settings = family()
  const B = settings.home.profiles.B
  expect(() => asMember({ ...B, limits: { ...limits, meal: '-5' } })).toThrow(/positive/)
  const w = calendar(today, settings).weeks[0]
  const result = dayOptions(catalog, ['tortilla', 'raspberry', 'greek'], w.plans.B, 2, false, false, 1)
  expect(result).toMatchObject({ failure: { code: 'MEAL_LIMIT' } })
})

it('calculates four separate meals, exact groceries, breakfast-only timing and an immutable restored snapshot', async () => {
  const s = family()
  Object.assign(s.home.profiles.B.routine, { refeed: 2, feast: 6, breakfast })
  const { dates, settings } = generate(s)
  const w = dates.weeks[0]
  const { A, B } = w.plans
  expect(w.status).toBe('optimal')
  if (B.status === 'infeasible' || A.status === 'infeasible') throw Error()
  expect(plannedGap(dates.weeks, 0, 'B', B)?.hours).toBe(38)
  expect(plannedGap(dates.weeks, 0, 'A', A)?.hours).toBe(42)
  expect(B.schedule.meal_times[2]).toEqual(['12:00', '15:00', '17:30', '08:00'])
  expect(B.schedule.meal_times[3]).toEqual(['12:00', '15:00', '17:30'])
  expect(hours(B, 2)).toBe('8 AM – 6 PM')
  expect(hours(B, 3)).toBe('12 PM – 6 PM')
  expect(A.days[2].meals).toHaveLength(3)
  const day = B.days[2]
  expect(day.meals.map((m) => m.recipe)).toEqual([...w.week.menu[2], breakfast.recipe])
  expect(mealCalories(day).reduce((s, n) => s + n, 0)).toBe(day.kcal)
  const meal = batch(catalog, w.week, w.plans, 2, 3, breakfast.recipe)
  expect(Object.keys(meal.servings)).toEqual(['B'])
  const sum = B.days.flatMap((d) => d.meals).reduce((n, m) => n.add(q(m.quantities.yogurt ?? 0)), q(0))
  expect(sum.equals(w.groceries.yogurt.shares.B)).toBe(true)
  const saved = { ...sample, configured: true, settings, revision: 4 }
  const row = snapshot(saved, w, 4)
  const plan = { ...saved, history: [row] }
  expect(row.people.B.days[2].meals[3]).toMatchObject({
    breakfast: true,
    time: '08:00',
    recipe: breakfast.recipe,
  })
  const broken = structuredClone(recordFor(plan))
  delete broken.history![0].people.B.days[2].meals[3].breakfast
  expect(() => checked(broken)).toThrow()
  const file = await exportBackup(plan)
  const restored = await previewBackup(file.text, today)
  const id = Object.keys(restored.plan.settings.home.profiles).find(
    (k) => k !== restored.plan.settings.home.lead,
  )!
  expect(restored.plan.history![0].people[id].days[2].meals).toEqual(row.people.B.days[2].meals)
  expect(restored.plan.settings.home.profiles[id].limits).toEqual(limits)
  expect(restored.dates.weeks[0].plans[id].breakfast).toEqual(B.breakfast)
}, 15000)
it('blocks excluded breakfasts, rejects a late time, and ignores breakfast while refeed is off', () => {
  const s = family()
  const b = s.home.profiles.B
  b.routine.breakfast = breakfast
  b.exclude = ['milk']
  const off = calendar(today, s).weeks[0]
  expect(off.plans.B.breakfast).toBeUndefined()
  b.routine.refeed = 2
  expect(calendar(today, s).weeks[0].plans.B).toMatchObject({
    status: 'infeasible',
    reason: { day: 2, slot: 3, code: 'EXCLUSION_CONFLICT' },
  })
  b.routine.breakfast = { ...breakfast, time: '12:00' }
  expect(() => calendar(today, s)).toThrow(/before Meal 1/)
  b.routine.refeed = 0
  b.routine.breakfast = { ...breakfast, time: '02:30' }
  expect(() => calendar('2026-03-08', s)).toThrow(/clock change/)
})

it('keeps the usual refeed off when a single week adds Sunday breakfast after a Saturday fast', () => {
  const s = family()
  const w = calendar(today, s).weeks[1]
  const b = w.week.members.B
  Object.assign(b, { fast: 1, refeed: 0, breakfast })
  const next = withSchedule(s, w.week, w.remembered)
  const prior = calendar(today, next).weeks[0]
  prior.week.members.B.fast = 6
  const effective = withSchedule(next, prior.week, prior.remembered)
  const { weeks } = calendar(today, effective)
  expect(plannedGap(weeks, 0, 'B', weeks[0].plans.B)?.hours).toBe(38)
  expect(weeks[2].plans.B.breakfast).toBeUndefined()
  const changed = structuredClone(s.home)
  changed.profiles.B.routine.window_start = '11:30'
  const revised = updateExceptions(effective, changed)[w.week.week_start].B
  expect(revised).toMatchObject({ refeed: 0, breakfast, window_start: '11:30' })
  expect(preview(w.week).status).toBe('valid')
})
it('keeps the same planned gap before and after Sunday rollover', () => {
  const s = structuredClone(initialSettings)
  const r = s.home.profiles.A.routine
  s.exceptions['2026-06-14'] = { A: { ...r, window_start: '09:00' } }
  s.exceptions['2026-06-21'] = { A: { ...r, fast: 0 } }
  for (const [iso, index] of [
    ['2026-06-20', 1],
    ['2026-06-21', 0],
  ] as const) {
    const { weeks } = calendar(iso, s)
    expect(plannedGap(weeks, index, 'A', weeks[index].plans.A)?.hours).toBe(45)
  }
})
it('validates flexible breakfast times during both clock changes', () => {
  for (const [date, time] of [
    ['2026-03-08', '02:30'],
    ['2026-11-01', '01:30'],
  ]) {
    const s = structuredClone(initialSettings)
    Object.assign(s.home.profiles.B.routine, {
      daily_18_6: false,
      refeed: 0,
      breakfast: { ...breakfast, time },
    })
    expect(() => calendar(date, s)).toThrow(/clock change/)
  }
})
it('checks a supplied metric weight without assuming an equation for maintenance', () => {
  const p = structuredClone(initialSettings.home.profiles.A)
  Object.assign(p, { units: 'metric', weight: '54.4311' })
  const result = preview({
    members: { A: asMember(p) },
    week_start: '2026-06-14',
    time_zone: 'America/Chicago',
  })
  expect(result.status === 'valid' && result.plans.A.warnings.map((w) => w.code)).toEqual([
    'HIGH_IMPLIED_LOSS',
  ])
})
