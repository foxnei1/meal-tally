import { catalogFor, type Editions } from '../domain/catalog/library'
import { catalog, type MealID } from '../domain/catalog/generated'
import { excludedIngredient, familyServing } from '../domain/nutrition/family'
import { q, rounded, zero } from '../domain/nutrition/exact'
import { date } from '../domain/nutrition/schedule'
import type { Week, Serving, Member } from '../domain/nutrition/types'
import { menuRow, planWeek, type PlannedWeek, type Settings, type Swap } from './calendar'
import { purchase, equalPurchase, type Change } from './kitchen'
import type { Home } from './household'
import type { Pricing } from './pricing'
import { food, recipe } from './sample'

export type Selection = { index: number; day: number; slot: number; source: string }
export type OpenSwap = (index: number, day: number, slot: number, source?: string) => void

export const recipeIds = (Object.keys(catalog.meals) as MealID[]).sort((a, b) =>
  recipe(a).name.localeCompare(recipe(b).name, 'en'),
)
export function nutrition(serving: Serving) {
  let energy = zero(),
    protein = zero(),
    fiber = zero()
  for (const [id, amount] of Object.entries(serving.quantities)) {
    const item = food(id)
    const factor = q(amount).mul(item.gPerUnit).div(100)
    energy = energy.add(factor.mul(item.kcal))
    protein = protein.add(factor.mul(item.protein))
    fiber = fiber.add(factor.mul(item.fiber))
  }
  return { energy: rounded(energy), protein: rounded(protein), fiber: rounded(fiber) }
}
export function baseMeal(key: string, editions?: Editions) {
  return familyServing(catalogFor(editions), key, { quarters: 4 })
}
const searchable = new Map(
  recipeIds.map((key) => [
    key,
    [recipe(key).name, ...Object.keys(recipe(key).lines).map((k) => food(k).name)].join(' ').toLowerCase(),
  ]),
)
export function search(key: string, text: string, editions?: Editions) {
  const dish = recipe(key, editions)
  const words =
    searchable.get(key as MealID) ??
    [dish.name, ...Object.keys(dish.lines).map((k) => food(k).name)].join(' ').toLowerCase()
  return text
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((part) => words.includes(part))
}
function personal(mode: Member['mode'], slot: number) {
  return mode === 'independent' || (mode === 'dinner_only' && slot !== 2)
}
export function sourceFor(week: Week, slot: number, member: string) {
  return member !== week.lead && week.members[member] && personal(week.members[member].mode, slot)
    ? member
    : 'household'
}
export function choices(week: Week, slot: number) {
  return ['household', ...Object.keys(week.members).filter((id) => sourceFor(week, slot, id) === id)]
}
export function menuAt(week: Week, { source, day, slot }: Selection) {
  const value = source === 'household' ? week.menu : week.members[source]?.menu
  const current = value?.[day]?.[slot]
  if (!current || sourceFor(week, slot, source) !== source) throw new Error('Choose a valid menu and meal.')
  return current
}
export function diners(data: PlannedWeek, selection: Selection) {
  const { day, slot, source } = selection
  const measured = Object.keys(data.plans).filter(
    (id) => sourceFor(data.week, slot, id) === source && data.plans[id].targets[day] !== 0,
  )
  const family =
    source === 'household'
      ? Object.keys(data.week.family ?? {}).filter((id) => data.week.family![id].slots.includes(slot))
      : []
  return [...measured, ...family]
}
export function conflicts(home: Home, people: string[], key: string, editions?: Editions) {
  return people.flatMap((id) => {
    const person = home.profiles[id] ?? home.family[id]
    const problem = excludedIngredient(catalogFor(editions), key, person.exclude)
    return problem ? [person.name + ' · ' + food(problem).name] : []
  })
}
export function original(settings: Settings, data: PlannedWeek, selection: Selection) {
  const { day, slot, source } = selection
  const index = data.first + day
  return menuRow(
    { ...settings, swaps: [] },
    settings.menu[index],
    data.plans[data.week.lead].dates[day],
    source,
    index,
  )[slot]
}

// Keep one assignment per menu, local date and slot. Restoring the rotation
// removes the assignment, allowing later menu matching to change that date.
export function withSwap(settings: Settings, data: PlannedWeek, selection: Selection, key: string) {
  const { day, source, slot } = selection
  menuAt(data.week, selection)
  if (recipe(key, data.week.editions)?.slot !== slot) throw new Error('Choose a recipe for this meal.')
  const edit: Swap = {
    source,
    slot,
    recipe: key,
    day: date(data.week.week_start).add({ days: day }).toString(),
  }
  const swaps = (settings.swaps ?? []).filter(
    (s) => s.day !== edit.day || s.slot !== slot || s.source !== source,
  )
  if (key !== original(settings, data, selection)) swaps.push(edit)
  return { ...settings, swaps }
}

export function previewSwap(base: PlannedWeek, selection: Selection, key: string) {
  const { day, slot, source } = selection
  if (menuAt(base.week, selection) === key) return base
  if (recipe(key, base.week.editions)?.slot !== slot) throw new Error('Choose a recipe for this meal.')
  const week = { ...base.week, members: { ...base.week.members } }
  const member = week.members[source]
  const menu = (source === 'household' ? week.menu : member.menu!).slice()
  menu[day] = menu[day].slice()
  menu[day][slot] = key
  if (source === 'household') week.menu = menu
  else week.members[source] = { ...member, menu }
  return planWeek(week, base.remembered, base.first, base.boundaries)
}

export function purchaseChanges(before: PlannedWeek, after: PlannedWeek, pricing?: Pricing) {
  const list: Change[] = []
  for (const id of new Set([...Object.keys(before.groceries), ...Object.keys(after.groceries)])) {
    const previous = before.groceries[id],
      next = after.groceries[id]
    const a = previous && purchase(id, previous, pricing),
      b = next && purchase(id, next, pricing)
    if (!a || !b || !equalPurchase(a, b))
      list.push({ id, start: before.week.week_start, before: a, after: b })
  }
  return list.sort((a, b) => food(a.id).name.localeCompare(food(b.id).name, 'en'))
}
export function portionsFor(data: PlannedWeek, choice: Selection, person: string) {
  const p = data.plans[person]
  if (!p)
    return familyServing(
      catalogFor(data.week.editions),
      menuAt(data.week, choice),
      data.week.family![person],
    )
  if (p.status === 'infeasible') throw new Error('Unresolved portions')
  return p.days[choice.day].meals[choice.slot]
}

export function otherChanges(before: PlannedWeek, after: PlannedWeek, choice: Selection) {
  return Object.keys(before.plans).flatMap((id) => {
    const a = before.plans[id],
      b = after.plans[id]
    if (a.status === 'infeasible' || b.status === 'infeasible') return []
    return a.days.flatMap((d, day) =>
      d.meals.flatMap((meal, slot) => {
        if (day === choice.day && slot === choice.slot) return []
        const next = b.days[day].meals[slot]
        const changed = Object.keys(meal.quantities).filter(
          (k) => !q(meal.quantities[k]).equals(next.quantities[k]),
        )
        return changed.length ? [{ id, day, slot, meal, next, changed }] : []
      }),
    )
  })
}
