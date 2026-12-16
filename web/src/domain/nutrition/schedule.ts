import { Temporal } from '@js-temporal/polyfill'
import { InputError } from './exact'
import { estimate, floors, review } from './tdee'
import { allocate } from './zigzag'
import type { Member, Schedule, Targets, Validation, WeekSettings } from './types'

export function date(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) throw new InputError('INVALID_DATE')
  try {
    return Temporal.PlainDate.from(value)
  } catch {
    throw new InputError('INVALID_DATE')
  }
}

function minutes(time: string) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new InputError('INVALID_TIME')
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}
const pad = (n: number) => String(n).padStart(2, '0')
export const clock = (n: number) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`

export function schedule(p: Member, dates: string[], zone: string): Schedule {
  const enabled = p.daily_18_6 === undefined ? false : p.daily_18_6
  if (typeof enabled !== 'boolean') throw new InputError('INVALID_SWITCH')
  const start = enabled ? minutes(p.window_start === undefined ? '12:00' : p.window_start) : 720,
    end = start + 360
  if (end > 1440) throw new InputError('INVALID_WINDOW')
  const times = [p.first_meal_time, p.snack_time, p.dinner_time].map((v, i) =>
    v === undefined ? start + [0, 180, 330][i] : minutes(v),
  )
  if (times[0] >= times[1] || times[1] >= times[2]) throw new InputError('MEAL_ORDER')
  if (enabled && (times[0] < start || times[2] > end)) throw new InputError('OUTSIDE_WINDOW')
  const refeed = p.refeed === undefined ? 2 : p.refeed
  const breakfast = refeed != null && p.breakfast ? minutes(p.breakfast.time) : undefined
  if (breakfast !== undefined && breakfast >= times[0]) throw new InputError('BREAKFAST_ORDER')
  // Preserve the established indices of Meal 1, snack and shared dinner.
  const forDay = (i: number) => (i === refeed && breakfast !== undefined ? [...times, breakfast] : times)
  const result: Schedule = {
    daily_18_6: enabled,
    window: enabled ? [clock(start), clock(end)] : null,
    meal_times: dates.map((_, i) => (p.fast === i ? [] : forDay(i).map(clock))),
    fast_interval: null,
  }
  if (!zone || /^[+-]/.test(zone)) throw new InputError('INVALID_ZONE')
  // Calendar arithmetic happens before zone resolution. Never guess at a DST fold.
  function local(day: Temporal.PlainDate, offset: number) {
    try {
      return day
        .toPlainDateTime()
        .add({ minutes: offset })
        .toZonedDateTime(zone, { disambiguation: 'reject' })
    } catch {
      throw new InputError('INVALID_LOCAL_TIME')
    }
  }
  const label = (d: Temporal.ZonedDateTime) => d.toString({ smallestUnit: 'minute', timeZoneName: 'never' })
  dates.forEach((iso, i) => {
    const day = date(iso)
    if (!enabled) {
      if (i !== p.fast) for (const offset of forDay(i)) local(day, offset)
    } else if (i === p.fast) {
      const before = local(day.subtract({ days: 1 }), end)
      const after = local(day.add({ days: 1 }), Math.min(...forDay((i + 1) % 7)))
      result.fast_interval = {
        window_close: label(before),
        next_meal: label(after),
        minutes: (after.epochMilliseconds - before.epochMilliseconds) / 60000,
      }
    } else {
      for (const offset of new Set([start, ...forDay(i), end])) local(day, offset)
    }
  })
  return result
}
export const profile = (week: WeekSettings, id: string): Member => {
  const p = week.members[id]
  return { ...p, feast: p.feast === undefined ? week.feast : p.feast }
}

export function preview(
  week: WeekSettings,
): { status: 'valid'; plans: Record<string, Targets> } | Validation {
  const plans: Record<string, Targets> = {}
  let member = ''
  try {
    const first = date(week.week_start)
    if (first.dayOfWeek !== 7) throw new InputError('INVALID_WEEK_START')
    const dates = Array.from({ length: 7 }, (_, i) => first.add({ days: i }).toString())
    for (member of Object.keys(week.members).sort()) {
      const p = profile(week, member)
      const energy = estimate(p),
        targets = allocate(p, energy)
      plans[member] = {
        energy,
        ...(p.limits ? { limits: p.limits } : {}),
        targets,
        ...floors(p),
        dates,
        schedule: schedule(p, dates, week.time_zone),
        warnings: review(member, energy, dates, p.fast, targets, 'target'),
      }
    }
    return { status: 'valid', plans }
  } catch (error) {
    if (!(error instanceof InputError)) throw error
    return { status: 'invalid', reason: { member, code: error.code } }
  }
}
