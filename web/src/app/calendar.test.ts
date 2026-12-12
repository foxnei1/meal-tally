import { expect, it, vi } from 'vitest'
import { catalog } from '../domain/catalog/generated'
import { calendar, dateRange, householdToday } from './calendar'

it('uses the household date even when UTC is already on Sunday', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-12-27T05:59:59Z'))
    expect(householdToday()).toBe('2026-12-26')
    vi.setSystemTime(new Date('2026-12-27T06:00:00Z'))
    expect(householdToday()).toBe('2026-12-27')
  } finally {
    vi.useRealTimers()
  }
})

it('keeps meals on the same dates across Sundays and the new year', () => {
  const saturday = calendar('2026-12-26')
  const sunday = calendar('2026-12-27')
  expect(saturday.todayIndex).toBe(6)
  expect(sunday.todayIndex).toBe(0)
  expect(saturday.weeks.slice(1).map((w) => w.week)).toEqual(sunday.weeks.slice(0, 2).map((w) => w.week))
  expect(dateRange(sunday.weeks[0].plans.A.dates)).toBe('Dec 27, 2026 – Jan 2, 2027')
  const menus = sunday.weeks.flatMap((w) => w.week.menu)
  expect(new Set(menus.flat())).toEqual(new Set(Object.keys(catalog.meals)))
  expect(new Set(menus.map((day) => day[2])).size).toBe(21)
  for (const { plans } of sunday.weeks) {
    expect(plans.A.status).toBe('optimal')
    expect(plans.B.status).toBe('optimal')
    expect(plans.A.schedule.meal_times[1]).toEqual([])
    expect(plans.B.schedule.meal_times[1]).toEqual(['12:00', '15:00', '17:30'])
  }
})
