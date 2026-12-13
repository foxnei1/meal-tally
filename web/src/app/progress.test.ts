import { expect, it } from 'vitest'
import { initialSettings, calendar } from './calendar'
import { sampleHome, profilePreview, weeklyLoss, type Profile } from './household'
import {
  inputFor,
  mass,
  shift,
  weightSeries,
  updateJournal,
  trend,
  suggestion,
  type Journal,
} from './progress'
import { q } from '../domain/nutrition/exact'

const today = '2026-06-16'
const adult: Profile = {
  ...sampleHome.profiles.A,
  goal: 'loss_rate',
  weight: '192',
  target: '165',
  rate: '1.5',
}
function history(loss = 1.5, change = 0.5) {
  const log: Journal = {}
  for (let i = 0; i <= 21; i++) {
    log[shift(today, -i)] = {
      weightLb: (190 + (i * change) / 7).toFixed(2),
      goalLoss: String(loss),
      intake: i === 0 ? { status: 'untracked' } : { status: 'adjusted', kcal: 1700 },
    }
  }
  return log
}
it('uses a weekly deficit, maintenance or surplus with either source without modifying protein', () => {
  expect(profilePreview(adult)).toMatchObject({ energy: { budget: 11900 }, protein_floor_mg: 110000 })
  const gain = { ...adult, goal: 'gain_rate' as const, rate: '0.5', target: '202' }
  expect(profilePreview(gain)).toMatchObject({
    energy: { budget: 18900, implied_loss: '-1/2' },
    protein_floor_mg: 110000,
  })
  expect(profilePreview({ ...gain, goal: 'maintain' })).toMatchObject({ energy: { budget: 17150 } })
  const metric = {
    ...gain,
    units: 'metric' as const,
    source: 'estimate' as const,
    age: '36',
    height: '180',
    weight: '80',
    target: '84',
    rate: '0.45359237',
  }
  expect(weeklyLoss(metric)).toBe(-1)
  const maintain = profilePreview({ ...metric, goal: 'maintain' })
  if (!('energy' in maintain)) throw new Error(maintain.error)
  expect(profilePreview(metric)).toMatchObject({ energy: { budget: maintain.energy.budget + 3500 } })
  expect(profilePreview({ ...adult, target: '198' }).error).toMatch(/below/)
  expect(profilePreview({ ...gain, target: '175' }).error).toMatch(/above/)
  expect(profilePreview({ ...gain, rate: '-1' }).error).toMatch(/positive/)
  expect(profilePreview({ ...gain, rate: '0' }).error).toMatch(/Maintain/)
})
it('uses only observed dates within the seven calendar days and keeps pounds exact across unit switches', () => {
  const p = { ...adult, units: 'metric' as const }
  let log: Journal = {}
  for (const [offset, weight] of [
    [-7, 90],
    [-6, 85],
    [-1, 84],
    [0, 83],
  ]) {
    const day = shift(today, offset)
    log = updateJournal(log, p, { ...inputFor(log, p, day, today), weight: String(weight) }, today, 1900, 3)
  }
  const points = weightSeries(log, p.units, today)
  expect(points.at(-1)).toEqual({ day: today, count: 3, value: 83, mean: 84 })
  const lb = log[today].weightLb!
  expect(mass(lb, 'us')).toBeCloseTo(183, 1)
  const edited = updateJournal(
    log,
    adult,
    { ...inputFor(log, adult, today, today), kind: 'as_planned' },
    today,
    0,
    7,
  )
  expect(edited[today].weightLb).toEqual(lb)
  expect(edited[today].intake).toEqual({ status: 'as_planned', revision: '7', kcal: 0 })
  expect(
    updateJournal(
      edited,
      adult,
      { ...inputFor(edited, adult, today, today), weight: '180' },
      today,
      2000,
      8,
    )[today].intake,
  ).toEqual(edited[today].intake)
})
it('rejects invalid daily values, future entries and implied intake for historical dates', () => {
  const input = inputFor({}, adult, today, today)
  for (const weight of ['0', '-12', 'Infinity', '170.3.4', ''])
    expect(() => updateJournal({}, adult, { ...input, weight }, today, 1500, 1)).toThrow()
  expect(() =>
    updateJournal({}, adult, { ...input, weight: '175', day: shift(today, 1) }, today, 1500, 1),
  ).toThrow(/earlier/)
  expect(() =>
    updateJournal({}, adult, { ...input, kind: 'as_planned', day: shift(today, -1) }, today, 1500, 1),
  ).toThrow(/past/)
  expect(() =>
    updateJournal({}, adult, { ...input, kind: 'adjusted', calories: '1.3' }, today, 1500, 1),
  ).toThrow(/whole number/)
  expect(
    updateJournal({}, adult, { ...input, kind: 'adjusted', calories: '0' }, today, 1500, 1)[today].weightLb,
  ).toBeNull()
})
it('offers a bounded step only after three consistent weekly misses with confirmed intake', () => {
  const log = history()
  const result = trend(log, today)
  expect(result.window?.estimated_kcal_per_day).toBe(1950)
  expect(suggestion(log, adult, today, 1700, result)).toMatchObject({
    delta: -100,
    start: '2026-06-21',
    next: 1600,
  })
  expect(suggestion(log, adult, today, 1700, trend(log, today, true))).toBeNull()
  const changed = structuredClone(log)
  changed[shift(today, -1)].goalLoss = '1'
  expect(suggestion(changed, adult, today, 1700, trend(changed, today))).toBeNull()
  expect(suggestion(log, { ...adult, target: '190' }, today, 1700, result)).toBeNull()
  expect(suggestion(log, adult, shift(today, 7), 1700, result)).toBeNull()
  expect(suggestion(log, adult, today, 1450, result)).toBeNull()
  log[shift(today, -1)].intake = { status: 'untracked' }
  expect(trend(log, today).missing_intake).toEqual([shift(today, -1)])
  expect(trend(log, today).window).toBeNull()
})
it('understands gain and maintenance rates and does not prompt on stale windows', () => {
  const log = history(-0.5, 1)
  const gain = { ...adult, goal: 'gain_rate' as const, target: '200', rate: '0.5' }
  expect(suggestion(log, gain, today, 1700, trend(log, today))?.delta).toBe(100)
  expect(trend(history(0, -1), today).review).toBe('slower')
  const later = shift(today, 1)
  log[later] = { weightLb: 190, goalLoss: '-1/2', intake: { status: 'untracked' } }
  const stale = trend(log, later)
  expect(stale.window?.end).toBe(today)
  expect(stale.review).toBeNull()
  expect(suggestion(log, gain, later, 1700, stale)).toBeNull()
})
it('a preview leaves this week and every other adult unchanged and cannot be applied twice', () => {
  const settings = structuredClone(initialSettings)
  settings.home.profiles.A = structuredClone(adult)
  const log = history()
  const next = suggestion(log, adult, today, 1700, trend(log, today))!
  expect(settings.home.profiles.A.adjustments).toEqual({})
  const before = calendar(today, settings)
  settings.home.profiles.A = next.profile
  const after = calendar(today, settings)
  expect(after.weeks[0]).toEqual(before.weeks[0])
  expect(after.weeks[1].plans.B).toEqual(before.weeks[1].plans.B)
  expect(q(after.weeks[1].plans.A.energy.average).valueOf()).toBe(1600)
  expect(suggestion(log, next.profile, today, 1700, trend(log, today))).toBeNull()
})
