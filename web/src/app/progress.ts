import * as v from 'valibot'
import { asPlanned, calibrate, type History } from '../domain/nutrition/calibration'
import { exact, q } from '../domain/nutrition/exact'
import { date } from '../domain/nutrition/schedule'
import type { Amount } from '../domain/nutrition/types'
import { adjustment, kgPerLb, pounds, weeklyLoss, type Profile } from './household'

const amount = v.union([
  v.pipe(v.number(), v.safeInteger()),
  v.pipe(v.string(), v.maxLength(48), v.regex(/^-?\d+(?:\.\d+|\/[1-9]\d*)?$/)),
])
const kcal = v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(99999))
const entrySchema = v.strictObject({
  weightLb: v.nullable(
    v.pipe(
      amount,
      v.check((x) => q(x).gt(0) && q(x).lte(9999)),
    ),
  ),
  goalLoss: v.nullable(amount),
  intake: v.variant('status', [
    v.strictObject({ status: v.literal('untracked') }),
    v.strictObject({ status: v.literal('as_planned'), kcal, revision: v.pipe(v.string(), v.minLength(1)) }),
    v.strictObject({ status: v.picklist(['adjusted', 'replaced']), kcal }),
  ]),
})
export const journalSchema = v.record(v.pipe(v.string(), v.regex(/^\d{4}-\d\d-\d\d$/)), entrySchema)
export type Journal = v.InferOutput<typeof journalSchema>
export type Entry = v.InferOutput<typeof entrySchema>
export type LogInput = {
  day: string
  weight: string
  kind: 'untracked' | 'as_planned' | 'adjusted' | 'replaced'
  calories: string
  confirmGoal: boolean
}
export function mass(lb: Amount, units: Profile['units']) {
  return (units === 'metric' ? q(lb).mul(kgPerLb) : q(lb)).valueOf()
}
export const precision = (n: number, digits = 2) => String(Number(n.toFixed(digits)))
export function inputFor(journal: Journal, p: Profile, day: string, today: string): LogInput {
  const row = journal[day]
  const current = weeklyLoss(p)
  return {
    day,
    weight: row?.weightLb != null ? precision(mass(row.weightLb, p.units), 4) : '',
    kind: row?.intake.status ?? 'untracked',
    calories: row && row.intake.status !== 'untracked' ? String(row.intake.kcal) : '',
    confirmGoal: row
      ? row.goalLoss != null && current !== null && q(row.goalLoss).equals(current)
      : day === today,
  }
}

export function updateJournal(
  journal: Journal,
  p: Profile,
  input: LogInput,
  today: string,
  planned: number,
  revision: number,
): Journal {
  const { day, kind, weight, calories } = input
  if (!day || day > today || day < '0001-01-01') throw new Error('Choose today or an earlier date.')
  date(day)
  const old = journal[day]
  const initial = inputFor(journal, p, day, today)
  let weightLb: Amount | null = null
  if (weight) {
    if (!/^\d{1,4}(?:\.\d{1,4})?$/.test(weight) || Number(weight) <= 0 || pounds(weight, p.units).gt(9999))
      throw new Error('Enter a positive weight with up to four decimal places.')
    weightLb = weight === initial.weight ? old.weightLb : exact(pounds(weight, p.units))
  }
  let intake: Entry['intake'] = { status: 'untracked' }
  if (kind === 'as_planned') {
    if (old?.intake.status === 'as_planned') intake = old.intake
    else {
      if (day !== today) throw new Error('Enter the actual calories for a past day.')
      intake = asPlanned(day, { revision: String(revision), kcal: { [day]: planned } })
    }
  } else if (kind !== 'untracked') {
    if (!/^\d{1,5}$/.test(calories))
      throw new Error('Enter the actual calories as a whole number, including zero if confirmed.')
    intake = { status: kind, kcal: Number(calories) }
  }
  if (weightLb === null && intake.status === 'untracked')
    throw new Error('Enter a weight or confirm your intake for the day.')
  // Correcting a reading must not silently relabel its historical goal.
  const goalLoss =
    weightLb === null
      ? null
      : old?.weightLb != null && input.confirmGoal === initial.confirmGoal
        ? old.goalLoss
        : input.confirmGoal
          ? weeklyLoss(p)
          : null
  return { ...journal, [day]: { weightLb, goalLoss, intake } }
}

export const shift = (day: string, days: number) => date(day).add({ days }).toString()
export function weightSeries(journal: Journal, units: Profile['units'], today: string) {
  const readings = Object.keys(journal)
    .filter((k) => k <= today && journal[k].weightLb !== null)
    .sort()
  const points = readings.map((day) => ({ day, value: mass(journal[day].weightLb!, units) }))
  return points.map(({ day, value }, i) => {
    const first = shift(day, -6)
    const week = points.slice(Math.max(0, i - 6), i + 1).filter((p) => p.day >= first)
    return { day, value, count: week.length, mean: week.reduce((s, p) => s + p.value, 0) / week.length }
  })
}

export function trend(journal: Journal, today: string, skipFirst = false) {
  const readings = Object.keys(journal)
    .filter((k) => k <= today && journal[k].weightLb !== null)
    .sort()
  const first = readings[0] ?? today
  const latest = readings.at(-1) ?? today
  const earliest = shift(first, skipFirst ? 28 : 21)
  const history: History = {
    weights_lb: {},
    intake: {},
    goals_lb_per_week: {},
    first_weigh_in: first,
    latest_weigh_in: latest,
  }
  for (const [day, entry] of Object.entries(journal)) {
    if (day > today) continue
    history.weights_lb[day] = entry.weightLb
    history.intake[day] = entry.intake
    history.goals_lb_per_week[day] = entry.goalLoss
  }
  // A daily log can complete a window on any weekday. Retain the newest
  // window's missing dates when an older complete estimate is displayed.
  const end = latest < earliest ? earliest : latest
  const check = (d: string) =>
    calibrate({
      ...history,
      first_weigh_in: shift(d, skipFirst ? -28 : -21),
      exclude_first_week: skipFirst,
      latest_weigh_in: d,
    })
  const current = check(end)
  if (!current.window && latest > earliest) {
    for (let i = readings.length - 2; i >= 0 && readings[i] >= earliest; i--) {
      const earlier = check(readings[i])
      if (earlier.window) return { ...current, window: earlier.window, review: null }
    }
  }
  return current
}

export function suggestion(
  journal: Journal,
  p: Profile,
  today: string,
  average: Amount,
  analysis: ReturnType<typeof trend>,
) {
  const { window: w, review } = analysis
  const goal = weeklyLoss(p)
  if (!w || q(w.estimated_kcal_per_day).lte(0) || !review || goal === null || w.end < shift(today, -6))
    return null
  if (Object.keys(p.adjustments).some((day) => day > w.start)) return null
  const end = journal[w.end]
  if (end.goalLoss == null || !q(end.goalLoss).equals(goal)) return null
  for (const [day, row] of Object.entries(journal)) {
    if (
      day >= w.start &&
      day <= w.end &&
      row.weightLb != null &&
      (row.goalLoss === null || !q(row.goalLoss).equals(goal))
    )
      return null
  }
  const last = mass(end.weightLb!, p.units)
  const mean = weightSeries(journal, p.units, today).at(-1)!.mean
  if (
    p.target &&
    ((p.goal === 'loss_rate' && Math.min(last, mean) <= Number(p.target)) ||
      (p.goal === 'gain_rate' && Math.max(last, mean) >= Number(p.target)))
  )
    return null
  const desired = q(w.estimated_kcal_per_day).sub(q(goal).mul(500))
  const diff = desired.sub(average).valueOf()
  // Offer one small step, only when intake-based and weight-based evidence agree.
  if ((review === 'faster' ? diff : -diff) < 25 || q(goal).gt(2) || q(goal).lt(-1)) return null
  const delta = Math.sign(diff) * Math.min(100, Math.floor(Math.abs(diff) / 25) * 25)
  const next = q(average).add(delta).valueOf()
  if (next < 1500 || desired.lte(0)) return null
  const start = shift(today, 7 - (date(today).dayOfWeek % 7))
  return {
    start,
    delta,
    next,
    profile: { ...p, adjustments: { ...p.adjustments, [start]: adjustment(p) + delta } },
  }
}
