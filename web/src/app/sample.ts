import { dishes, type Editions } from '../domain/catalog/library'
import { catalog, type FoodID } from '../domain/catalog/generated'
import { mealEnergy, weeklyToleranceKcal } from '../domain/nutrition/scaler'
import { sum, q } from '../domain/nutrition/exact'
import type { Amount, Day, Member, Plan } from '../domain/nutrition/types'

export type Adult = string
export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const labels = ['Meal 1', 'Snack', 'Dinner']
export const fmt = (n: number) => n.toLocaleString('en-US')
export const dayType = (p: Member, i: number) =>
  i === p.fast
    ? 'Fast'
    : i === p.feast
      ? 'Feast'
      : i === (p.refeed === undefined ? 2 : p.refeed)
        ? 'Refeed'
        : 'Standard'
export const recipe = (id: string, editions?: Editions) => dishes(editions)[id]
export const food = (key: string) => catalog.ingredients[key as FoodID]
export const portions = (v: Amount, key: string) => {
  const amount = q(v)
  const text =
    amount.d === 1n
      ? fmt(amount.valueOf())
      : 1000n % amount.d === 0n
        ? fmt(amount.valueOf())
        : amount.d > 100n && amount.gte('1/1000')
          ? '≈ ' + fmt(amount.valueOf())
          : amount.toFraction(true)
  return text + ' ' + food(key).unit
}
export const localTime = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h % 24 < 12 ? ' AM' : ' PM')
}
export function hours(plan: Plan, day?: number) {
  const window = plan.schedule.window
  const early = plan.schedule.meal_times.findIndex((times) => times.length === 4)
  const usual = window?.map(localTime).join(' – ') ?? 'Flexible timing'
  if (early < 0 || (day !== undefined && day !== early)) return usual
  const start = localTime(plan.schedule.meal_times[early][3])
  if (day === early) return window ? start + ' – ' + localTime(window[1]) : start + ' breakfast'
  return usual + ' · ' + weekdays[early] + ' breakfast at ' + start
}
export const mealOrder = <T>(meals: T[]) =>
  (meals.length === 4 ? [3, 0, 1, 2] : meals.map((_, i) => i)).map((slot) => ({ meal: meals[slot], slot }))
export function weeklyLimitGap(p: Plan) {
  if (!p.limits || p.status === 'infeasible') return 0
  return -p.delta_kcal > weeklyToleranceKcal ? -p.delta_kcal : 0
}

export function limitSummary(p: Plan) {
  if (!p.limits) return ''
  const deficit = weeklyLimitGap(p)
  const gap =
    deficit && !p.warnings.some((w) => w.code === 'LIMIT_SHORTFALL')
      ? fmt(deficit) + ' kcal below the weekly goal. '
      : ''
  return (
    gap + 'Limits · ' + fmt(p.limits.meal) + ' kcal per meal and ' + fmt(p.limits.snack) + ' per snack.'
  )
}
export type RememberedDays = Record<Adult, { fast: number; feast: number; refeed?: number }>

// The rounded labels must add back to the day's exact rounded total.
export function mealCalories(day: Day) {
  const values = day.meals.map((m) => mealEnergy(catalog, m))
  const kcal = values.map((v) => v.floor().valueOf())
  const rest = day.kcal - sum(kcal)
  const fraction = values.map((v, i) => v.sub(kcal[i]))
  const order = values.map((_, i) => i).sort((a, b) => fraction[b].compare(fraction[a]) || a - b)
  for (const i of order.slice(0, rest)) kcal[i]++
  return kcal
}
