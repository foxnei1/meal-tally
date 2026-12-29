import { Temporal } from '@js-temporal/polyfill'
import example from '../../../reference/python/example_week.json'
import rotations from '../../../reference/python/rotations.json'
import { catalogFor, type Library } from '../domain/catalog/library'
import { solve } from '../domain/nutrition/household'
import { date } from '../domain/nutrition/schedule'
import type { Plan, Week, Member } from '../domain/nutrition/types'
import { localTime, weekdays, type Adult, type RememberedDays } from './sample'

import { asMember, sampleHome, scheduleFields, type Routine, type Home, type Exceptions } from './household'
import { preview } from '../domain/nutrition/schedule'

export const householdToday = (zone: string = example.time_zone) =>
  Temporal.Now.plainDateISO(zone).toString()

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

export const rotation = [example, ...rotations].flatMap((w) => w.menu)
export const originalMenu = rotation.map((_, i) => i)
export type Swap = { day: string; source: string; slot: number; recipe: string }
export type MenuRow = [string, string, string]
export type GeneratedDay = { rows: Record<string, MenuRow>; extra: Record<string, 0 | 1> }
export type Generated = Record<string, GeneratedDay>
export type Settings = {
  library?: Library
  generated?: Generated
  swaps?: Swap[]
  home: Home
  exceptions: Exceptions
  menu: number[]
  baggingByWeek?: Record<string, Week['bagging']>
}
export const initialSettings: Settings = { home: sampleHome, exceptions: {}, menu: originalMenu }

export function routineFor(person: Member, last: RememberedDays[Adult]): Routine {
  return {
    fast: person.fast ?? null,
    feast: person.feast ?? null,
    refeed: person.refeed === undefined ? 2 : person.refeed,
    lastRefeed: last.refeed,
    breakfast: person.breakfast,
    daily_18_6: !!person.daily_18_6,
    window_start: person.window_start!,
    lastFast: last.fast,
    lastFeast: last.feast,
  }
}

function sameSetting(a: Routine, b: Routine, k: keyof Routine) {
  if (k === 'lastRefeed') return (a.lastRefeed ?? a.refeed ?? 2) === (b.lastRefeed ?? b.refeed ?? 2)
  if (k === 'breakfast')
    return (
      a.breakfast?.time === b.breakfast?.time &&
      a.breakfast?.recipe === b.breakfast?.recipe &&
      a.breakfast?.quarters === b.breakfast?.quarters
    )
  return a[k] === b[k]
}
export function withSchedule(settings: Settings, week: Week, days: RememberedDays): Settings {
  const exceptions = { ...settings.exceptions }
  const changed: Exceptions[string] = {}
  for (const id of Object.keys(settings.home.profiles)) {
    const routine = routineFor(week.members[id], days[id])
    const standard = settings.home.profiles[id].routine
    if ((Object.keys(routine) as (keyof Routine)[]).some((key) => !sameSetting(routine, standard, key)))
      changed[id] = routine
  }
  if (Object.keys(changed).length) exceptions[week.week_start] = changed
  else delete exceptions[week.week_start]
  return { ...settings, exceptions }
}

// Weekly edits were saved as complete routines. A week that only moved the
// eating window should inherit a new fast day rather than freeze the old one.
export function updateExceptions(settings: Settings, home: Home): Exceptions {
  const result: Exceptions = {}
  for (const [date, entries] of Object.entries(settings.exceptions)) {
    for (const [id, entry] of Object.entries(entries)) {
      const old = settings.home.profiles[id]?.routine
      const next = home.profiles[id]?.routine
      if (!old || !next || !entry) continue
      const merged = { ...entry }
      for (const keys of [
        ['fast', 'lastFast'],
        ['feast', 'lastFeast'],
        ['refeed', 'lastRefeed'],
        ['breakfast'],
        ['daily_18_6', 'window_start'],
      ] as const) {
        if (keys.every((k) => sameSetting(entry, old, k)))
          for (const k of keys) Object.assign(merged, { [k]: next[k] })
      }
      if (
        Array.from(new Set([...Object.keys(merged), ...Object.keys(next)] as (keyof Routine)[])).some(
          (k) => !sameSetting(merged, next, k),
        )
      ) {
        try {
          scheduleFields(merged)
        } catch {
          throw new Error(
            home.profiles[id].name +
              ' has conflicting weekly settings for ' +
              date +
              '. Review the special days or clear weekly exceptions under Basics.',
          )
        }
        result[date] ??= {}
        result[date][id] = merged
      }
    }
  }
  return result
}

export function generatedDay(settings: Settings, iso: string, index: number) {
  return settings.generated?.[iso] ?? settings.generated?.['r' + index]
}

export function menuRow(settings: Settings, choice: number, iso: string, source: string, index?: number) {
  const offset = source === 'household' ? 0 : settings.home.offset
  const row = index === undefined ? undefined : generatedDay(settings, iso, index)?.rows[source]
  const result = (row ?? rotation[(choice + 7 * offset) % rotation.length]).slice()
  for (const edit of settings.swaps ?? [])
    if (edit.day === iso && edit.source === source) result[edit.slot] = edit.recipe
  return result
}

type Boundaries = { before?: Record<string, Routine>; after?: Record<string, Routine> }
export function planWeek(
  week: Week,
  remembered: RememberedDays,
  first: number,
  boundaries: Boundaries = {},
) {
  const result = solve(catalogFor(week.editions), week)
  return {
    week,
    remembered,
    first,
    boundaries,
    plans: result.plans,
    status: result.status,
    bags: result.bags.length,
    prep: result.bags,
    groceries: result.groceries,
    conflicts: result.conflicts ?? [],
  }
}
export type PlannedWeek = ReturnType<typeof planWeek>

export function calendar(today: string, settings: Settings = initialSettings) {
  const { home, exceptions, menu } = settings
  const day = date(today)
  const todayIndex = day.dayOfWeek % 7
  const sunday = day.subtract({ days: todayIndex })
  const elapsed = date(example.week_start).until(sunday, { largestUnit: 'week' }).weeks
  const weeks = [0, 1, 2].map((index) => {
    const first = ((((elapsed + index) % 3) + 3) % 3) * 7
    const week_start = sunday.add({ weeks: index }).toString()
    const choices = menu.slice(first, first + 7)
    const days = choices.map((_, i) => sunday.add({ days: i + index * 7 }).toString())
    const menuFor = (source: string) =>
      choices.map((choice, i) => menuRow(settings, choice, days[i], source, first + i))
    const members: Week['members'] = {}
    const remembered = {} as RememberedDays
    for (const id of Object.keys(home.profiles)) {
      const p = home.profiles[id]
      const routine = exceptions[week_start]?.[id] ?? p.routine
      remembered[id] = { fast: routine.lastFast, feast: routine.lastFeast, refeed: routine.lastRefeed }
      const mode = id === home.lead ? 'household' : home.sharing
      members[id] = { ...asMember(p, mode, week_start), ...scheduleFields(routine) }
      if (mode !== 'household') members[id].menu = menuFor(id)
      const second = days.map((iso, i) => generatedDay(settings, iso, first + i)?.extra[id])
      if (second.some((slot) => slot !== undefined)) members[id].second = second
    }
    const week: Week = {
      ...(settings.library ? { editions: settings.library.editions } : {}),
      week_start,
      time_zone: home.zone,
      lead: home.lead,
      bagging: settings.baggingByWeek?.[week_start] ?? home.bagging,
      family: home.family,
      members,
      menu: menuFor('household'),
    }
    const check = preview(week)
    if (check.status === 'invalid') {
      const who = home.profiles[check.reason.member as Adult]?.name ?? home.name
      const why =
        check.reason.code === 'INVALID_LOCAL_TIME'
          ? 'Choose a different eating window for the clock change.'
          : 'Review the calorie goal and special days.'
      throw new Error(`${who} · Week of ${week_start}. ${why}`)
    }
    // Keep just the adjoining routines when a neighbor is outside the
    // visible three weeks. Sunday rollover must not change the same gap.
    function adjacent(offset: number) {
      const key = sunday.add({ weeks: index + offset }).toString()
      return Object.fromEntries(
        Object.entries(home.profiles).map(([id, p]) => [id, exceptions[key]?.[id] ?? p.routine]),
      )
    }
    return planWeek(week, remembered, first, {
      ...(index === 0 ? { before: adjacent(-1) } : {}),
      ...(index === 2 ? { after: adjacent(1) } : {}),
    })
  })
  return { todayIndex, weeks }
}

export type Calendar = ReturnType<typeof calendar>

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
  const boundaries = weeks[index].boundaries
  const previous = weeks[index - 1]?.plans[member]
  const next = weeks[index + 1]?.plans[member]
  let start = Temporal.Instant.from(interval.window_close).toZonedDateTimeISO(zone)
  let end = Temporal.Instant.from(interval.next_meal).toZonedDateTimeISO(zone)
  try {
    if (!plan.targets[0] && previous) {
      if (!previous.schedule.window) return null
      const last = previous.targets[6] ? 6 : 5
      start = local(previous.dates[last], previous.schedule.window[1])
    } else if (!plan.targets[0] && boundaries.before) {
      const r = boundaries.before[member]
      if (!r?.daily_18_6) return null
      const last = date(plan.dates[0]).subtract({ days: r.fast === 6 ? 2 : 1 })
      const [h, m] = r.window_start.split(':').map(Number)
      start = local(last.toString(), h + 6 + ':' + m)
    }
    if (!plan.targets[6] && next) {
      const first = next.targets[0] ? 0 : 1
      end = local(
        next.dates[first],
        next.schedule.meal_times[first][3] ?? next.schedule.meal_times[first][0],
      )
    } else if (!plan.targets[6] && boundaries.after) {
      const r = boundaries.after[member]
      if (!r) return null
      const first = r.fast === 0 ? 1 : 0
      const time =
        r.refeed === first && r.breakfast ? r.breakfast.time : r.daily_18_6 ? r.window_start : '12:00'
      end = local(
        date(plan.dates[6])
          .add({ days: first + 1 })
          .toString(),
        time,
      )
    }
  } catch (error) {
    // A time beyond the planning horizon can be skipped or repeated.
    // Do not display a guessed interval or lose the current week.
    if (error instanceof RangeError) return null
    throw error
  }
  const label = (time: Temporal.ZonedDateTime) =>
    weekdays[time.dayOfWeek % 7] + ' at ' + localTime(time.hour + ':' + time.minute)
  return {
    hours: (end.epochMilliseconds - start.epochMilliseconds) / 3600000,
    startAt: start.epochMilliseconds,
    endAt: end.epochMilliseconds,
    from: label(start),
    to: label(end),
  }
}
