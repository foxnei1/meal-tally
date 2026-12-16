// Regression probes from the milestone audit. Run by name until each fix lands.
// All properties describe desired behavior, so a reproduced defect exits nonzero.
import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import * as v from 'valibot'
import { calendar, initialSettings } from '../app/calendar'
import { asMember } from '../app/household'
import { suggestedSize } from '../app/pricing'
import { suggestion, trend, type Journal } from '../app/progress'
import { historySchema, snapshot } from '../data/history'
import { sample } from '../data/planRecord'
import { importRecipe } from '../domain/catalog/import'
import { preview } from '../domain/nutrition/schedule'
import { example } from './planner'

// Model both possible sort orders after backup ID remapping, deterministically.
// Keep the household lead, insertion order, menus, people and times unchanged.
export const restore = fc.property(
  fc.record({
    quarters: fc.integer({ min: 1, max: 8 }),
    later: fc.constantFrom('13:00', '14:00', '15:00'),
  }),
  ({ quarters, later }) => {
    const s = structuredClone(initialSettings)
    const { A, B } = s.home.profiles
    const C = {
      ...structuredClone(B),
      name: 'Third adult',
      average: '2100',
      routine: { ...B.routine, window_start: later },
    }
    s.home.family['family-01'] = {
      name: 'Child',
      kind: 'child',
      ageBand: '6-12',
      quarters,
      slots: [2],
      exclude: [],
    }
    s.home.profiles = { A, 'adult-1': B, 'adult-2': C }
    const before = calendar('2026-06-16', s).weeks[0]
    s.home.profiles = { A, 'adult-2': B, 'adult-1': C }
    const after = calendar('2026-06-16', s).weeks[0]
    for (const w of [before, after])
      assert.ok(w.status === 'optimal' || w.status === 'approximate', 'Expected a solved week')
    assert.deepEqual(Object.keys(after.groceries).sort(), Object.keys(before.groceries).sort())
    for (const [id, item] of Object.entries(before.groceries))
      assert.equal(
        after.groceries[id].required,
        item.required,
        'Changing only profile IDs changed the amount of ' + id,
      )
  },
)

export const history = fc.property(
  fc.record({
    index: fc.nat(100),
    field: fc.constantFrom('fish', 'raw', 'buy'),
    week: fc.integer({ min: 0, max: 2 }),
  }),
  ({ index, field, week }) => {
    const row = structuredClone(snapshot(sample, example().weeks[week], 1, '2026-12-15T00:00:00.000Z'))
    assert.ok(v.is(historySchema, [row]), 'Unmodified week failed validation')
    const bag = row.bags[index % row.bags.length]
    if (field === 'fish') bag.fish = !bag.fish
    else if (field === 'raw') bag.raw = 0
    else row.list[bag.ingredient].buy = 0
    assert.ok(
      !v.is(historySchema, [row]),
      'Saved week accepted inconsistent ' + field + ' for ' + bag.ingredient,
    )
  },
)

export const clock = fc.property(
  fc.record({
    spring: fc.boolean(),
    minute: fc.integer({ min: 0, max: 59 }),
    window: fc.boolean(),
  }),
  ({ spring, minute, window }) => {
    const time = (spring ? '02:' : '01:') + String(minute).padStart(2, '0')
    const result = preview({
      week_start: spring ? '2026-03-08' : '2026-11-01',
      time_zone: 'America/Chicago',
      members: {
        A: {
          mode: 'household',
          exclude: [],
          tdee: 2200,
          goal_mode: 'maintain',
          protein: 90,
          fast: 1,
          feast: 6,
          refeed: 0,
          daily_18_6: window,
          breakfast: { recipe: 'raspberry', quarters: 1, time },
        },
      },
    })
    assert.ok(
      result.status === 'invalid' && result.reason.code === 'INVALID_LOCAL_TIME',
      'Expected rejection of a skipped or repeated local breakfast time',
    )
  },
)

export const weightWarning = fc.property(fc.integer({ min: 100, max: 149 }), (weight) => {
  const A = asMember({
    ...initialSettings.home.profiles.A,
    weight: String(weight),
    units: 'us',
    source: 'known',
    maintenance: '2450',
    goal: 'manual_average',
    average: '1700',
  })
  const result = preview({ week_start: '2026-06-14', time_zone: 'America/Chicago', members: { A } })
  assert.equal(result.status, 'valid')
  // 7 * (2450 - 1700) / 3500 = 1.5, above the spec's weight-based threshold.
  assert.ok(
    result.plans.A.warnings.some((w) => w.code === 'HIGH_IMPLIED_LOSS'),
    'Entered weight did not trigger the specified target warning',
  )
})

export const skipWeek = fc.property(fc.integer({ min: 1, max: 6 }), (early) => {
  const journal: Journal = {}
  for (let i = -early; i <= 28; i++) {
    const day = new Date(Date.UTC(2026, 10, 17 + i)).toISOString().slice(0, 10)
    journal[day] = {
      weightLb: i === -early || [7, 14, 21, 28].includes(i) ? 180 : null,
      goalLoss: 1,
      intake: { status: 'adjusted', kcal: 2000 },
    }
  }
  const today = '2026-12-15'
  const p = { ...initialSettings.home.profiles.A, goal: 'loss_rate' as const, rate: '1' }
  const analysis = trend(journal, today, true)
  assert.ok(
    suggestion(journal, p, today, 2000, analysis) === null,
    'Skipping week one requires five aligned readings',
  )
})

export const sizes = fc.property(fc.integer({ min: 8, max: 64 }), (oz) => {
  // The second mass is deliberately about one quarter of the first.
  const size = oz + ' oz (' + Math.round(oz * 7.1) + ' g)'
  const suggested = suggestedSize('yogurt', {
    id: 'sample',
    title: 'Sample yogurt',
    size,
    soldBy: 'unit',
    regular: null,
    promo: null,
    stock: '',
    available: true,
    aisle: '',
    expires: 0,
  })
  assert.equal(suggested, undefined, 'Contradictory package weights should require review')
})

export const directions = fc.property(
  fc.record({
    whole: fc.integer({ min: 1, max: 9 }),
    fraction: fc.integer({ min: 1, max: 99 }),
  }),
  ({ whole, fraction }) => {
    const step = whole + '.' + fraction + ' hours before serving, chill the fruit.'
    const form = importRecipe(
      ['Fruit bowl', 'Serves 2', 'Ingredients', '150 g blueberries', 'Instructions', step].join('\n'),
    )
    assert.equal(form.directions, step, 'Decimal at the start of an instruction was stripped')
  },
)
