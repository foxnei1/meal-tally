// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { displayRate, weeklyLoss } from '../app/household'
import { calendar, withSchedule } from '../app/calendar'
import {
  storageKey,
  loadPlan,
  savePlan,
  replacePlan,
  UnreadablePlan,
  readCurrent,
} from './localStorageRepository'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it('isolates browser plans, backup reads and recovery by signed-in account', () => {
  const pilot = savePlan({ ...loadPlan(), configured: true })
  expect(loadPlan('alex').configured).toBe(false)
  const alex = savePlan({ ...loadPlan('alex'), configured: true }, 'alex')
  expect(readCurrent(alex, 'alex')).toEqual(alex)
  expect(loadPlan('jo').configured).toBe(false)
  localStorage.setItem(storageKey + '.jo', 'unreadable')
  expect(() => loadPlan('jo')).toThrow(UnreadablePlan)
  replacePlan(new UnreadablePlan('unreadable'), loadPlan('alex'), 'jo')
  expect(loadPlan('jo').configured).toBe(true)
  expect(loadPlan('alex')).toEqual(alex)
  expect(loadPlan()).toEqual(pilot)
})

it('retains one adult’s dated exception and remembered day when the week becomes current', () => {
  const plan = loadPlan()
  const selected = calendar('2026-06-20', plan.settings).weeks[1]
  selected.week.members.A.window_start = '10:30'
  selected.remembered.A.feast = 5
  const settings = withSchedule(plan.settings, selected.week, selected.remembered)
  expect(Object.keys(settings.exceptions['2026-06-21'])).toEqual(['A'])
  savePlan({ ...plan, settings })
  const stored = loadPlan()
  const { weeks } = calendar('2026-06-21', stored.settings)
  expect(weeks[0].plans.A.schedule.window?.[0]).toBe('10:30')
  expect(weeks[0].remembered.A.feast).toBe(5)
  expect(weeks[0].plans.B.schedule.window?.[0]).toBe('12:00')
  expect(weeks[1].plans.A.schedule.window?.[0]).toBe('12:00')
})

it('rejects edits from a stale tab and does not overwrite an unreadable household', () => {
  const stale = loadPlan()
  const current = savePlan({ ...stale, configured: true })
  expect(() => savePlan(stale)).toThrow(/Another tab/)
  expect(loadPlan()).toEqual(current)
  for (const invalid of [
    '{',
    JSON.stringify({ ...current, version: 999 }),
    JSON.stringify({ ...current, settings: { ...current.settings, menu: [-1] } }),
  ]) {
    localStorage.setItem(storageKey, invalid)
    expect(() => loadPlan()).toThrow(/original data/)
    expect(() => savePlan(current)).toThrow()
    expect(localStorage.getItem(storageKey)).toBe(invalid)
  }
})

it('does not commit to memory when the browser refuses the write', () => {
  const before = savePlan(loadPlan())
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError')
  })
  expect(() => savePlan({ ...before, configured: true })).toThrow('Full')
  expect(loadPlan()).toEqual(before)
})
it('opens a version 1 two-adult home without writing until the next explicit save', () => {
  const current = savePlan(loadPlan())
  const legacy = JSON.parse(JSON.stringify(current))
  legacy.version = 1
  delete legacy.settings.home.family
  localStorage.setItem(storageKey, JSON.stringify(legacy))
  const read = loadPlan()
  expect(read.settings.home.family).toEqual({})
  expect(read.settings.home.profiles).toEqual(current.settings.home.profiles)
  expect(JSON.parse(localStorage.getItem(storageKey)!).version).toBe(1)
  savePlan(read)
  expect(JSON.parse(localStorage.getItem(storageKey)!).version).toBe(6)
})

it('reads older pounds-per-week profiles in metric households and keeps zero at maintenance', () => {
  const legacy = JSON.parse(JSON.stringify(savePlan(loadPlan())))
  legacy.version = 2
  delete legacy.journals
  const profiles = legacy.settings.home.profiles
  for (const p of [profiles.A, profiles.B]) {
    Object.assign(p, {
      source: 'estimate',
      age: '40',
      weight: '92',
      height: '180',
      goal: 'loss_rate',
      units: 'metric',
      rate: '1',
    })
    delete p.target
    delete p.adjustments
  }
  profiles.B.rate = '0'
  localStorage.setItem(storageKey, JSON.stringify(legacy))
  const next = loadPlan()
  expect(displayRate(next.settings.home.profiles.A)).toBe('0.4536')
  expect(next.settings.home.profiles.B.goal).toBe('maintain')
  expect(next.journals).toEqual({})
  expect(weeklyLoss(loadPlan().settings.home.profiles.A)).toBe(1)
  savePlan(next)
  expect(weeklyLoss(loadPlan().settings.home.profiles.A)).toBe(1)
})

it('validates the adult, date, intake and weight before replacing any history', () => {
  const saved = savePlan({ ...loadPlan(), configured: true })
  const row = { weightLb: '170.25', intake: { status: 'untracked' as const }, goalLoss: null }
  const record = savePlan({ ...saved, journals: { A: { '2026-06-16': row } } })
  expect(loadPlan().journals).toEqual(record.journals)
  const invalid: (typeof record.journals)[] = [
    { 'adult-dead': record.journals.A },
    { 'family-ab': record.journals.A },
    { A: { '2026-02-30': row } },
    { A: { '2026-06-16': { ...row, weightLb: '-1' } } },
    { A: { '2026-06-16': { ...row, intake: { status: 'adjusted' as const, kcal: -200 } } } },
  ]
  for (const journals of invalid) {
    expect(() => savePlan({ ...record, journals })).toThrow()
    expect(loadPlan()).toEqual(record)
  }
})

it('opens version 4 and rejects invalid or duplicate dated meal changes without overwriting the plan', () => {
  const legacy = JSON.parse(JSON.stringify(savePlan(loadPlan())))
  legacy.version = 4
  delete legacy.settings.swaps
  const original = JSON.stringify(legacy)
  localStorage.setItem(storageKey, original)
  const plan = loadPlan()
  expect(plan.settings.swaps).toBeUndefined()
  expect(localStorage.getItem(storageKey)).toBe(original)
  const edit = { source: 'household', day: '2026-06-17', slot: 2, recipe: 'greek' }
  const save = (swaps: (typeof edit)[]) => savePlan({ ...plan, settings: { ...plan.settings, swaps } })
  for (const swaps of [
    [edit, { ...edit, recipe: 'salmon' }],
    [{ ...edit, day: '2026-02-30' }],
    [{ ...edit, source: 'adult-dead' }],
    [{ ...edit, slot: 0 }],
    [{ ...edit, recipe: 'missing' }],
  ]) {
    expect(() => save(swaps)).toThrow()
    expect(localStorage.getItem(storageKey)).toBe(original)
  }
  save([edit])
  expect(loadPlan().settings.swaps).toEqual([edit])
})
