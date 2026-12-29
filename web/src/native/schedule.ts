import { Temporal } from '@js-temporal/polyfill'
import { calendar as buildCalendar, plannedGap, type Calendar, type Settings } from '../app/calendar'
import type { Snapshot } from '../data/history'
import type { Adult } from '../app/sample'

export const channels = {
  grocery_reminders: ['Groceries', 'Open the shopping list.', 'Groceries'],
  prep_reminders: ['Weekly prep', 'Review your prep list.', 'Prep'],
  kitchen_timers: ['Cooking', 'Check your kitchen schedule.', 'Prep'],
  daily_plan: ['Meal preview', 'Your plan is ready to review.', 'Today'],
  fasting_cues: ['Fasting schedule', 'Check your schedule.', 'Today'],
  weigh_in: ['Weigh-in', 'Time for your weekly check-in.', 'Progress'],
} as const
export type Category = keyof typeof channels
export const categories = Object.keys(channels) as Category[]
export type Preferences = {
  enabled: Category[]
  quietFrom: string
  quietTo: string
  weekday: number
  morning: string
}
export const defaults: Preferences = {
  enabled: [],
  quietFrom: '22:00',
  quietTo: '07:00',
  weekday: 0,
  morning: '07:00',
}
export type Alert = { id: number; at: number; channelId: Category; event: string }
export type Day = {
  date: string
  meals: number[]
  fast?: { startAt: number; endAt: number }
}

// A saved preference or a generated rotation alone cannot publish a date.
// Only use the latest saved week, and never infer timers from a serving time.
export function confirmedDays(calendar: Calendar, member: Adult, history: Snapshot[], zone: string, settings?: Settings) {
  const days: Day[] = []
  const latest = new Map<string, Snapshot>()
  for (const row of history)
    if ((latest.get(row.start)?.revision ?? 0) < row.revision) latest.set(row.start, row)
  let weeks = calendar.weeks
  // A Saturday fast can end after the calendar rolls forward on Sunday.
  // Verify the previous schedule against its own saved snapshot as well.
  const first = weeks[0]
  const previous = Temporal.PlainDate.from(first.week.week_start).subtract({ weeks: 1 }).toString()
  if (settings && first.boundaries.before?.[member]?.fast === 6 && latest.has(previous)) {
    const prior = buildCalendar(previous, settings).weeks[0]
    if (prior.plans[member]?.status !== 'infeasible') weeks = [prior, ...weeks]
  }
  for (const [index, week] of weeks.entries()) {
    const plan = week.plans[member]
    const row = latest.get(week.week.week_start)
    if (!row || row.zone !== zone || !row.people[member] || !plan || plan.status === 'infeasible')
      continue
    const gap = plannedGap(weeks, index, member, plan)
    const saved = row.people[member].days
    if (
      !saved.every(
        (d, i) =>
          d.meals.length === plan.days[i].meals.length &&
          d.meals.every(
            (m, j) =>
              m.time === plan.schedule.meal_times[i][j] && m.recipe === plan.days[i].meals[j].recipe,
          ),
      )
    )
      continue
    for (const [i, date] of plan.dates.entries()) {
      const meals = saved[i].meals.flatMap(({ time }) => (time ? [instant(date, time, zone)] : []))
      days.push({ date, meals, fast: gap ?? undefined })
    }
  }
  return days
}

function instant(date: string, clock: string, zone: string) {
  const [hours, minutes] = clock.split(':').map(Number)
  try {
    return Temporal.PlainDate.from(date)
      .toPlainDateTime()
      .add({ hours, minutes })
      .toZonedDateTime(zone, { disambiguation: 'reject' }).epochMilliseconds
  } catch {
    // Skip nonexistent or ambiguous local times on clock changes.
    return NaN
  }
}

export function quiet(clock: string, { quietFrom: a, quietTo: b }: Preferences) {
  return a < b ? a <= clock && clock < b : a > b && (clock >= a || clock < b)
}

// Android notification IDs must fit a signed int. Never put an account,
// installation ID, household name or meal contents in notification data.
function stableId(key: string) {
  let n = 2166136261
  for (const ch of key) n = Math.imul(n ^ ch.charCodeAt(0), 16777619)
  return n & 0x7fffffff || 1
}

export function matchesTap(
  scope: string,
  date: string,
  channel: Category,
  id: number,
  at: number,
  zone: string,
) {
  if (!Number.isSafeInteger(at) || Math.abs(at) > 8.64e15) return false
  const local = Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(zone)
  if (local.toPlainDate().toString() !== date) return false
  const events = {
    weigh_in: ['check-in'], daily_plan: ['preview'], fasting_cues: ['start', 'end'],
    grocery_reminders: ['list'], prep_reminders: ['labels'], kitchen_timers: [],
  }
  return events[channel].some((event) => stableId(JSON.stringify([scope, date, channel, event])) === id)
}

export function schedule(days: Day[], prefs: Preferences, zone: string, now: number, scope: string) {
  const today = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone).toPlainDate()
  const until = today.add({ days: 7 }).toString()
  const published = new Set(days.map((d) => d.date))
  const result = new Map<number, Alert>()
  function add(channelId: Category, at: number, event: string) {
    if (!prefs.enabled.includes(channelId) || !Number.isFinite(at) || at <= now) return
    const local = Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(zone)
    const date = local.toPlainDate().toString()
    if (
      !published.has(date) ||
      date < today.toString() ||
      date >= until ||
      quiet(local.toPlainTime().toString({ smallestUnit: 'minute' }), prefs)
    )
      return
    const id = stableId(JSON.stringify([scope, date, channelId, event]))
    result.set(id, { id, at, channelId, event })
  }
  for (const { date, meals, fast } of days) {
    const weekday = Temporal.PlainDate.from(date).dayOfWeek % 7
    if (weekday === 0) {
      add('grocery_reminders', instant(date, '08:00', zone), 'list')
      add('prep_reminders', instant(date, '13:00', zone), 'labels')
    }
    if (weekday === prefs.weekday) add('weigh_in', instant(date, prefs.morning, zone), 'check-in')
    const preview = instant(date, '10:30', zone)
    if (meals.some((m) => m > preview)) add('daily_plan', preview, 'preview')
    if (fast && fast.endAt > fast.startAt) {
      add('fasting_cues', fast.startAt, 'start')
      add('fasting_cues', fast.endAt, 'end')
    }
    // Every current bag has schedule_status NO_VERIFIED_SCHEDULE. Do not
    // register a delayed Android alarm for a time-critical cooking step.
  }
  return [...result.values()].sort((a, b) => a.at - b.at || a.id - b.id)
}
