import { addAmounts, exact, InputError, q } from './exact'
import type { Amount, Catalog, Diner, FamilyConflict, Plan, Serving, Week } from './types'

export function excludedIngredient(catalog: Catalog, id: string, exclude: string[]) {
  if (!exclude.length) return
  return Object.keys(catalog.meals[id].lines)
    .sort()
    .find((key) => {
      const tags = catalog.ingredients[key].tags
      return !tags || exclude.includes(key) || tags.some((tag) => exclude.includes(tag))
    })
}

export function familyConflicts(catalog: Catalog, week: Week, day: number) {
  const conflicts: FamilyConflict[] = []
  for (const [id, diner] of Object.entries(week.family ?? {})) {
    for (const slot of diner.slots) {
      const recipe = week.menu[day][slot]
      if (catalog.meals[recipe]?.slot !== slot) throw new InputError('MISSING_SLOT')
      const ingredient = excludedIngredient(catalog, recipe, diner.exclude)
      if (ingredient) conflicts.push({ id, day, slot, ingredient })
    }
  }
  return conflicts
}

// A cook's estimate of extra ingredients. It is independent of any adult's
// calorie allocation and does not assign an intake or schedule to the diner.
export function familyServing(catalog: Catalog, recipe: string, diner: Pick<Diner, 'quarters'>): Serving {
  if (!Number.isInteger(diner.quarters) || diner.quarters < 1 || diner.quarters > 8)
    throw new InputError('INVALID_SERVINGS')
  const quantities: Record<string, Amount> = {}
  for (const [key, line] of Object.entries(catalog.meals[recipe].lines)) {
    const base = typeof line === 'object' ? line.base : line
    quantities[key] = exact(q(base).mul(diner.quarters).div(4))
  }
  return { recipe, quantities }
}

export function batch(
  catalog: Catalog,
  week: Week,
  plans: Record<string, Plan>,
  day: number,
  slot: number,
  recipe: string,
) {
  const measured: Record<string, Serving> = {}
  const family: Record<string, Serving> = {}
  for (const [id, p] of Object.entries(plans)) {
    if (p.status === 'infeasible') throw new InputError('INCOMPLETE_WEEK')
    const meal = p.days[day].meals[slot]
    if (meal?.recipe === recipe) measured[id] = meal
  }
  if (week.menu[day][slot] === recipe) {
    for (const [id, d] of Object.entries(week.family ?? {})) {
      if (!d.slots.includes(slot)) continue
      if (excludedIngredient(catalog, recipe, d.exclude)) throw new InputError('EXCLUSION_CONFLICT')
      family[id] = familyServing(catalog, recipe, d)
    }
  }
  const servings = { ...measured, ...family }
  const totals = (set: Record<string, Serving>) =>
    Object.fromEntries(
      Object.keys(catalog.meals[recipe].lines).map((key) => [
        key,
        exact(addAmounts(Object.values(set).map((s) => s.quantities[key]))),
      ]),
    )
  return { measured, family, servings, total: totals(servings), bowl: totals(family) }
}
