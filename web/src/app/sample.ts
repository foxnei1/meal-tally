import { catalog, type MealID, type FoodID } from '../domain/catalog/generated'
import { mealEnergy } from '../domain/nutrition/scaler'
import { sum, q } from '../domain/nutrition/exact'
import type { Amount, Day, Member, Plan } from '../domain/nutrition/types'

export const adults = ['A', 'B'] as const
export type Adult = (typeof adults)[number]
export const partner = (id: Adult) => (id === 'A' ? 'B' : 'A')
export const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const labels = ['Meal 1', 'Snack', 'Dinner']
export const fmt = (n: number) => n.toLocaleString('en-US')
export const dayType = (p: Member, i: number) =>
  i === p.fast ? 'Fast' : i === p.feast ? 'Feast' : i === (p.refeed ?? 2) ? 'Refeed' : 'Standard'
export const recipe = (id: string) => catalog.meals[id as MealID]
export const food = (key: string) => catalog.ingredients[key as FoodID]
export const portions = (v: Amount, key: string) => {
  const amount = q(v)
  const text =
    amount.d === 1n
      ? fmt(amount.valueOf())
      : amount.d === 2n
        ? String(amount.valueOf())
        : amount.toFraction(true)
  return text + ' ' + food(key).unit
}
export const localTime = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h % 24 < 12 ? ' AM' : ' PM')
}
export const hours = (plan: Plan) => plan.schedule.window?.map(localTime).join(' – ') ?? 'Flexible timing'
export type RememberedDays = Record<Adult, { fast: number; feast: number }>
export const defaults: RememberedDays = { A: { fast: 1, feast: 6 }, B: { fast: 1, feast: 6 } }

// The three rounded labels must add back to the day's exact rounded total.
export function mealCalories(day: Day) {
  const values = day.meals.map((m) => mealEnergy(catalog, m))
  const kcal = values.map((v) => v.floor().valueOf())
  const rest = day.kcal - sum(kcal)
  const fraction = values.map((v, i) => v.sub(kcal[i]))
  const order = values.map((_, i) => i).sort((a, b) => fraction[b].compare(fraction[a]) || a - b)
  for (const i of order.slice(0, rest)) kcal[i]++
  return kcal
}
