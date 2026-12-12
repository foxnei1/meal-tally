import { Temporal } from '@js-temporal/polyfill'
import example from '../../../reference/python/example_week.json'
import rotations from '../../../reference/python/rotations.json'
import { catalog } from '../domain/catalog/generated'
import { solve } from '../domain/nutrition/household'
import { date } from '../domain/nutrition/schedule'
import type { Plan, Week } from '../domain/nutrition/types'
import { defaults, localTime, weekdays, type Adult, type RememberedDays } from './sample'

export const householdToday = () => Temporal.Now.plainDateISO(example.time_zone).toString()

export function dailyName(iso: string) {
  return date(iso).toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

export function dateRange(dates: string[]) {
  const start = date(dates[0])
  const end = date(dates[dates.length - 1])
  const first = start.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: start.year !== end.year ? 'numeric' : undefined,
  })
  const last =
    start.month === end.month
      ? end.day + ', ' + end.year
      : end.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return first + ' – ' + last
}

export function planWeek(week: Week, remembered: RememberedDays = defaults) {
  return { week, remembered, plans: solve(catalog, week).plans }
}
export type PlannedWeek = ReturnType<typeof planWeek>

export function calendar(today: string) {
  const day = date(today)
  const todayIndex = day.dayOfWeek % 7
  const sunday = day.subtract({ days: todayIndex })
  const menus = [example, ...rotations]
  // Keep the menu for a given Sunday stable when "next week" becomes "this week".
  const elapsed = date(example.week_start).until(sunday, { largestUnit: 'week' }).weeks
  const weeks = menus.map((_, index) => {
    const offset = (((elapsed + index) % menus.length) + menus.length) % menus.length
    const week_start = sunday.add({ weeks: index }).toString()
    return planWeek({ ...(example as Week), week_start, menu: menus[offset].menu })
  })
  return { todayIndex, weeks }
}

// The single-week solver repeats its window outside the week. Use the actual
// neighboring plan instead when an edited fast crosses a visible Sunday.
export function plannedGap(weeks: PlannedWeek[], index: number, member: Adult, plan: Plan) {
  const interval = plan.schedule.fast_interval
  if (!interval) return null
  const zone = weeks[index].week.time_zone
  const local = (iso: string, clock: string) => {
    const [hours, minutes] = clock.split(':').map(Number)
    return date(iso)
      .toPlainDateTime()
      .add({ hours, minutes })
      .toZonedDateTime(zone, { disambiguation: 'reject' })
  }
  const previous = weeks[index - 1]?.plans[member]
  const next = weeks[index + 1]?.plans[member]
  let start = Temporal.Instant.from(interval.window_close).toZonedDateTimeISO(zone)
  let end = Temporal.Instant.from(interval.next_meal).toZonedDateTimeISO(zone)
  if (!plan.targets[0] && previous) {
    if (!previous.schedule.window) return null
    const last = previous.targets[6] ? 6 : 5
    start = local(previous.dates[last], previous.schedule.window[1])
  }
  if (!plan.targets[6] && next) {
    const first = next.targets[0] ? 0 : 1
    end = local(next.dates[first], next.schedule.meal_times[first][0])
  }
  const label = (time: Temporal.ZonedDateTime) =>
    weekdays[time.dayOfWeek % 7] + ' at ' + localTime(time.hour + ':' + time.minute)
  return {
    hours: (end.epochMilliseconds - start.epochMilliseconds) / 3600000,
    from: label(start),
    to: label(end),
  }
}
