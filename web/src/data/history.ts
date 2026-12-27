import { editionsSchema, recipeKey, dishes, catalogFor } from '../domain/catalog/library'
import * as v from 'valibot'
import type { Calendar, PlannedWeek } from '../app/calendar'
import { checkedFor, purchase, sunday } from '../app/kitchen'
import { adultKey, zones } from '../app/household'
import { catalog, sha256 } from '../domain/catalog/generated'
import { storedCatalog } from '../domain/catalog/compatibility'
import { q, zero } from '../domain/nutrition/exact'
import type { Amount, Food } from '../domain/nutrition/types'
import { familyServing } from '../domain/nutrition/family'
import type { LocalPlan } from './planRecord'

// A resolved week is deliberately separate from profiles, price credentials,
// invitation data and journals. Never rerun the solver to display old portions.
const n = v.pipe(v.number(), v.safeInteger(), v.minValue(0))
const amount = v.union([n, v.pipe(v.string(), v.maxLength(128), v.regex(/^\d+(?:\.\d+|\/[1-9]\d*)?$/))])
// A weekly total can combine many independent ingredient denominators.
const aggregate = v.union([n, v.pipe(v.string(), v.maxLength(4096), v.regex(/^\d+(?:\.\d+|\/[1-9]\d*)?$/))])
const food = v.picklist(Object.keys(catalog.ingredients))
const dish = recipeKey
const diner = v.union([adultKey, v.pipe(v.string(), v.regex(/^family-[a-f0-9]+$/))])
const title = v.pipe(v.string(), v.minLength(1), v.maxLength(160))
const serving = v.strictObject({
  breakfast: v.optional(v.literal(true)),
  recipe: dish,
  quantities: v.record(food, amount),
  count: v.optional(v.literal(2)),
  time: v.optional(v.pipe(v.string(), v.regex(/^(?:[01]?\d|2[0-3]):[0-5]\d$/))),
})
const day = v.strictObject({
  meals: v.pipe(v.array(serving), v.maxLength(4)),
  kcal: v.nullable(n),
  target: v.nullable(n),
  protein: v.nullable(n),
  fiber: v.nullable(n),
})
export const snapshotSchema = v.strictObject({
  editions: v.optional(editionsSchema),
  start: sunday,
  revision: v.pipe(n, v.minValue(1)),
  at: v.pipe(v.string(), v.isoTimestamp()),
  catalog: storedCatalog,
  engine: v.literal(1),
  name: title,
  zone: v.picklist(zones),
  people: v.record(
    diner,
    v.strictObject({
      name: title,
      days: v.pipe(v.array(day), v.length(7)),
      budget: v.nullable(n),
      protein: v.nullable(n),
      fiber: v.nullable(n),
    }),
  ),
  list: v.record(
    food,
    v.strictObject({ required: aggregate, buy: aggregate, form: title, unit: title, checked: v.boolean() }),
  ),
  bags: v.array(
    v.strictObject({
      day: v.pipe(n, v.maxValue(6)),
      recipe: dish,
      ingredient: food,
      raw: amount,
      portions: v.record(diner, amount),
      breakfast: v.optional(v.literal(true)),
      fish: v.boolean(),
    }),
  ),
  status: v.picklist(['optimal', 'approximate']),
})
export type Snapshot = v.InferOutput<typeof snapshotSchema>
// Reconcile the frozen plates directly. A later catalog edit or a new
// solver result must never be used to reconstruct historical portions.
function reconciles(row: Snapshot) {
  const foods: Record<string, Food> = catalog.ingredients
  const remaining = new Map<string, Amount>()
  const totals = new Map<string, ReturnType<typeof zero>>()
  const add = (id: string, amount: Amount) => totals.set(id, (totals.get(id) ?? zero()).add(q(amount)))
  const key = (id: string, day: number, recipe: string, ingredient: string, breakfast?: true) =>
    JSON.stringify([id, day, recipe, ingredient, !!breakfast])
  for (const [id, p] of Object.entries(row.people))
    for (const [day, d] of p.days.entries())
      for (const meal of d.meals) {
        for (const [ingredient, value] of Object.entries(meal.quantities)) {
          if (q(value).equals(0)) continue
          if (foods[ingredient].yield === undefined) add(ingredient, value)
          else remaining.set(key(id, day, meal.recipe, ingredient, meal.breakfast), value)
        }
      }
  for (const bag of row.bags) {
    const f = foods[bag.ingredient]
    if (!f.yield || bag.fish !== (f.tags?.includes('fish') ?? false)) return false
    let cooked = zero()
    for (const [id, value] of Object.entries(bag.portions)) {
      const k = key(id, bag.day, bag.recipe, bag.ingredient, bag.breakfast)
      const plate = remaining.get(k)
      if (plate === undefined || !q(plate).equals(q(value))) return false
      remaining.delete(k)
      cooked = cooked.add(q(value))
    }
    if (!cooked.gt(0) || !cooked.div(f.yield).mul(2).ceil().div(2).equals(q(bag.raw))) return false
    add(bag.ingredient, bag.raw)
  }
  if (remaining.size || totals.size !== Object.keys(row.list).length) return false
  for (const [id, total] of totals) {
    const f = foods[id],
      item = row.list[id]
    // Pack sizes were not persisted in historical weeks. Check the amount
    // needed and allow oversupply from the pack in use at the time.
    if (
      !item ||
      item.unit !== f.unit ||
      item.form !== (f.yield === undefined ? f.state : 'raw') ||
      !total.equals(q(item.required)) ||
      q(item.buy).lt(total)
    )
      return false
  }
  return true
}
export const historySchema = v.pipe(
  v.array(snapshotSchema),
  v.check((rows) => {
    const keys = new Set<string>()
    for (const row of rows) {
      const key = row.start + '/' + row.revision
      if (keys.has(key) || !Object.keys(row.people).length) return false
      keys.add(key)
      const meals = dishes(row.editions)
      if (row.bags.some((b) => !meals[b.recipe])) return false
      for (const [id, p] of Object.entries(row.people)) {
        const family = id.startsWith('family-')
        if (family !== (p.budget === null)) return false
        for (const d of p.days) {
          if (
            family !== (d.kcal === null) ||
            (!family && d.meals.length !== (d.kcal ? (d.meals[3]?.breakfast ? 4 : 3) : 0))
          )
            return false
          const slots = new Set<number>()
          for (const [i, m] of d.meals.entries()) {
            const recipe = meals[m.recipe]
            if (!recipe) return false
            if (m.breakfast) {
              if (
                family ||
                i !== 3 ||
                recipe.slot >= 2 ||
                m.count ||
                !m.time ||
                m.time >= (d.meals[0]?.time ?? '')
              )
                return false
            } else {
              if (slots.has(recipe.slot) || (m.count && (family || recipe.slot === 2))) return false
              slots.add(recipe.slot)
            }
            if (
              Object.keys(m.quantities).length !== Object.keys(recipe.lines).length ||
              Object.keys(recipe.lines).some((k) => !Object.hasOwn(m.quantities, k))
            )
              return false
          }
        }
      }
      if (!reconciles(row)) return false
    }
    return true
  }),
)
export function snapshot(
  plan: LocalPlan,
  data: PlannedWeek,
  revision: number,
  at = new Date().toISOString(),
): Snapshot {
  const { week, plans, status } = data
  const { home } = plan.settings
  if (status === 'search_incomplete' || status === 'infeasible')
    throw new Error('Only complete weeks can be saved.')
  const people: Snapshot['people'] = {}
  for (const [id, p] of Object.entries(plans)) {
    if (p.status === 'infeasible') throw new Error('Missing meal plan.')
    people[id] = {
      name: home.profiles[id].name,
      budget: p.energy.budget,
      protein: p.protein_floor_mg,
      fiber: p.fiber_floor_mg,
      days: p.days.map((d, i) => ({
        kcal: d.kcal,
        protein: d.protein_mg,
        fiber: d.fiber_mg,
        target: p.targets[i],
        meals: d.meals.map((m, j) => ({
          ...m,
          ...(j === 3 ? { breakfast: true as const } : {}),
          time: p.schedule.meal_times[i][j],
        })),
      })),
    }
  }
  for (const [id, p] of Object.entries(home.family)) {
    people[id] = {
      name: p.name,
      budget: null,
      protein: null,
      fiber: null,
      days: week.menu.map((row) => ({
        target: null,
        kcal: null,
        protein: null,
        fiber: null,
        meals: row.flatMap((key, i) =>
          p.slots.includes(i) ? [familyServing(catalogFor(week.editions), key, p)] : [],
        ),
      })),
    }
  }
  const checks = checkedFor(data, plan.shopping, plan.pricing)
  const list: Snapshot['list'] = {}
  for (const [id, g] of Object.entries(data.groceries)) {
    const { buy, required, form, unit } = purchase(id, g, plan.pricing)
    list[id] = { buy, required, form, unit, checked: !!checks[id] }
  }
  const bags = data.prep.map(({ day, recipe, ingredient, raw, portions, fish_warning, breakfast }) => ({
    day,
    recipe,
    ingredient,
    raw,
    portions,
    ...(breakfast ? { breakfast } : {}),
    fish: fish_warning,
  }))
  const used = new Set(
    Object.values(people).flatMap((p) => p.days.flatMap((d) => d.meals.map((m) => m.recipe))),
  )
  const editions = Object.fromEntries(Object.entries(week.editions ?? {}).filter(([key]) => used.has(key)))
  return {
    ...(Object.keys(editions).length ? { editions } : {}),
    engine: 1,
    catalog: sha256,
    start: week.week_start,
    name: home.name,
    zone: home.zone,
    revision,
    at,
    people,
    list,
    bags,
    status,
  }
}
export const keyOf = (w: Snapshot) => w.start + '/' + w.revision
export function mergeHistory(rows: Snapshot[], add: Snapshot[]) {
  const known = new Set(rows.map(keyOf))
  return [...rows, ...add.filter((w) => !known.has(keyOf(w)))]
}

// The 'as planned' entry points to the revision on screen before the log write.
// Capture that exact revision even if intervening edits were only groceries.
export function publication(
  old: LocalPlan,
  before: Calendar | undefined,
  next: LocalPlan,
  after: Calendar,
) {
  const changed = old.settings !== next.settings || old.configured !== next.configured
  const logged = Object.values(next.journals).some((log) =>
    Object.values(log).some(
      (e) => e.intake.status === 'as_planned' && e.intake.revision === String(old.revision),
    ),
  )
  const result: Snapshot[] = []
  const at = new Date().toISOString()
  if (before && old.revision > 0 && (old.configured || !next.configured) && (changed || logged)) {
    for (const w of changed ? before.weeks : before.weeks.slice(0, 1))
      result.push(snapshot(old, w, old.revision, at))
  }
  if (changed) {
    for (const w of after.weeks) {
      const row = snapshot(next, w, old.revision + 1, at)
      const prior = result.find((s) => s.start === row.start)
      if (!prior || JSON.stringify({ ...prior, revision: row.revision }) !== JSON.stringify(row))
        result.push(row)
    }
  }
  return result
}
