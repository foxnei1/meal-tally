import * as v from 'valibot'
import { catalog, type MealID, type FoodID } from './generated'
import { exact, positive, q } from '../nutrition/exact'
import type { Amount, Catalog, Line } from '../nutrition/types'
import book from '../../../../reference/python/recipes.json'

const text = (size: number) => v.pipe(v.string(), v.maxLength(size))
const short = text(24)
export const itemSchema = v.strictObject({
  food: text(80),
  amount: short,
  unit: short,
  original: text(350),
  role: v.picklist(['fixed', 'protein_lever', 'carb_lever', 'fat_lever']),
  min: short,
  max: short,
  step: short,
})
export const formSchema = v.strictObject({
  name: text(110),
  tier: v.picklist(['A', 'B', 'C', 'D']),
  serves: short,
  source: text(500),
  tools: text(350),
  items: v.pipe(v.array(itemSchema), v.maxLength(50)),
  directions: text(12000),
})
export type RecipeForm = v.InferOutput<typeof formSchema>
export type Item = v.InferOutput<typeof itemSchema>
export type Dish = {
  name: string
  slot: number
  tier: string
  version: number
  lines: Record<string, Line>
}
export const rootKey = v.pipe(v.string(), v.regex(/^dish-[a-f0-9]{24}$/))
export const editionKey = v.pipe(v.string(), v.regex(/^dish-[a-f0-9]{24}-v[1-9]\d{0,4}$/))
export const recipeKey = v.union([v.picklist(Object.keys(catalog.meals)), editionKey])
const memberKey = v.pipe(v.string(), v.regex(/^(?:A|B|(?:adult|family)-[a-f0-9]+)$/))
export const slotOf = (tier: string) => (tier === 'D' ? 2 : tier === 'C' ? 1 : 0)
export const rootOf = (key: string) => key.replace(/-v\d+$/, '')
export const numberOf = (key: string) => Number(key.split('-v')[1] ?? 0)
export const emptyItem = (): Item => ({
  food: '',
  amount: '',
  unit: '',
  role: 'fixed',
  min: '',
  max: '',
  step: '',
  original: '',
})
export const blankForm = (): RecipeForm => ({
  name: '',
  serves: '1',
  tier: 'D',
  tools: '',
  source: '',
  items: [emptyItem()],
  directions: '',
})
export const ingredient = (key: string) =>
  Object.hasOwn(catalog.ingredients, key) ? catalog.ingredients[key as FoodID] : undefined
export const unitsFor = (unit: string) =>
  unit === 'g' || unit === 'oz' ? ['g', 'oz', 'lb', 'kg'] : unit === 'tsp' ? ['tsp', 'tbsp'] : [unit]
export function parseAmount(raw: string) {
  const value = raw.trim().replace(/^\./, '0.')
  const mixed = value.match(/^(\d+)\s+(\d+\/[1-9]\d*)$/)
  const n = mixed ? q(mixed[1]).add(q(mixed[2])) : positive(value)
  if (n.lte(0) || n.gt(100000) || n.d > 1000000n)
    throw Error('Enter a positive amount, such as 2, 0.5 or 1/3.')
  return n
}
function factor(unit: string) {
  return q(
    ({ kg: 1000, oz: '28.349523125', lb: '453.59237', tbsp: 3 } as Record<string, Amount>)[unit] ?? 1,
  )
}
export function compile(form: RecipeForm, version = 1): Dish {
  const name = form.name.trim()
  if (!name) throw Error('Give the recipe a name.')
  if (!/^[1-9]\d?$/.test(form.serves))
    throw Error('Enter the number of servings in the full recipe (1–99).')
  if (!form.items.length) throw Error('Add at least one ingredient.')
  const lines: Record<string, Line> = {}
  let combinations = 1
  const slot = slotOf(form.tier)
  for (const [i, row] of form.items.entries()) {
    const f = ingredient(row.food)
    if (!f) throw Error('Choose a catalog match for ingredient ' + (i + 1) + '.')
    if (lines[row.food] !== undefined) throw Error('Combine the amounts for ' + f.name + ' into one line.')
    if (!unitsFor(f.unit).includes(row.unit))
      throw Error('Check the unit for ' + f.name + '. Use ' + f.unit + ' or a compatible unit.')
    const convert = (value: string) => {
      try {
        const n = parseAmount(value).mul(factor(row.unit)).div(factor(f.unit)).div(form.serves)
        if (n.mul(f.gPerUnit).gt(10000)) throw Error()
        return n
      } catch {
        throw Error(
          'Check the quantity for ' + f.name + '. Enter a positive amount, such as 2, 0.5 or 1/3.',
        )
      }
    }
    const base = convert(row.amount)
    if (row.role === 'fixed') lines[row.food] = exact(base)
    else {
      const min = convert(row.min),
        max = convert(row.max),
        step = convert(row.step)
      const count = max.sub(min).div(step)
      if (
        min.gt(base) ||
        max.lt(base) ||
        max.lte(min) ||
        count.d !== 1n ||
        base.sub(min).div(step).d !== 1n
      )
        throw Error(
          f.name +
            ' needs a range that includes the base amount. The base and maximum must fall on a step from the minimum.',
        )
      combinations *= count.valueOf() + 1
      if (combinations > [16, 16, 700][slot])
        throw Error('Too many portion combinations. Use larger steps or keep more ingredients fixed.')
      lines[row.food] = {
        role: row.role,
        base: exact(base),
        min: exact(min),
        max: exact(max),
        step: exact(step),
      }
    }
  }
  if (!form.directions.trim()) throw Error('Add the preparation steps, one per line.')
  return { name, slot, tier: form.tier, version, lines }
}
export function issue(form: RecipeForm) {
  if (!v.is(formSchema, form)) return 'Check the length of the recipe and its ingredient lines.'
  try {
    compile(form)
    return ''
  } catch (e) {
    return e instanceof Error ? e.message : 'Review this recipe.'
  }
}
export const editionsSchema = v.record(
  editionKey,
  v.pipe(
    formSchema,
    v.check((form) => !issue(form)),
  ),
)
export type Editions = v.InferOutput<typeof editionsSchema>
export const librarySchema = v.strictObject({
  editions: editionsSchema,
  drafts: v.record(rootKey, formSchema),
  ratings: v.record(
    v.union([rootKey, v.picklist(Object.keys(catalog.meals))]),
    v.record(memberKey, v.picklist([1, 2, 3, 4, 5])),
  ),
})
export type Library = v.InferOutput<typeof librarySchema>
export const emptyLibrary: Library = { editions: {}, drafts: {}, ratings: {} }
export const latest = (editions: Editions = {}) => {
  const versions = new Map<string, string>()
  for (const key of Object.keys(editions)) {
    const root = rootOf(key)
    if (numberOf(key) > numberOf(versions.get(root) ?? '')) versions.set(root, key)
  }
  return versions
}
// Cache by the immutable household object. Version IDs alone are unsafe
// across independent household restores and simultaneous Worker requests.
const cache = new WeakMap<Editions, Record<string, Dish>>()
export function dishes(editions?: Editions): Record<string, Dish> {
  if (!editions) return catalog.meals
  let meals = cache.get(editions)
  if (!meals) {
    meals = { ...catalog.meals }
    for (const [key, form] of Object.entries(editions)) meals[key] = compile(form, numberOf(key))
    cache.set(editions, meals)
  }
  return meals
}
export function catalogFor(editions?: Editions): Catalog {
  return editions ? { ingredients: catalog.ingredients, meals: dishes(editions) } : catalog
}
export function methodFor(id: string, editions?: Editions) {
  const form = editions?.[id]
  if (!form) return book.recipes[id as MealID]
  return {
    tools: [
      form.tools.trim().replace(/\.$/, ''),
      'Original recipe serves ' + form.serves,
      'Use the portions shown here',
    ]
      .filter(Boolean)
      .join('. '),
    steps: form.directions
      .split(/\r?\n/)
      .map((text) => ({ text: text.trim() }))
      .filter((s) => s.text),
  }
}
export function copyForm(id: string, editions?: Editions): RecipeForm {
  if (editions?.[id]) return structuredClone(editions[id])
  const dish = dishes()[id]
  const method = methodFor(id)
  return {
    ...blankForm(),
    name: dish.name,
    tier: dish.tier as RecipeForm['tier'],
    tools: method.tools,
    source: 'Meal Tally · ' + dish.name,
    items: Object.entries(dish.lines).map(([key, line]) => {
      const row = { ...emptyItem(), food: key, unit: ingredient(key)!.unit }
      return typeof line === 'object'
        ? {
            ...row,
            amount: String(line.base),
            role: line.role as Item['role'],
            min: String(line.min),
            max: String(line.max),
            step: String(line.step),
          }
        : { ...row, amount: String(line) }
    }),
    directions: method.steps.map((s) => s.text).join('\n'),
  }
}
export function saveRecipe(lib: Library, root: string, form: RecipeForm, approved: boolean): Library {
  v.parse(rootKey, root)
  v.parse(formSchema, form)
  if (!approved) return { ...lib, drafts: { ...lib.drafts, [root]: form } }
  compile(form)
  const drafts = { ...lib.drafts }
  delete drafts[root]
  const version = numberOf(latest(lib.editions).get(root) ?? '') + 1
  return { ...lib, drafts, editions: { ...lib.editions, [root + '-v' + version]: form } }
}
export function summary(lib: Library, key: string) {
  const scores = Object.values(lib.ratings[rootOf(key)] ?? {})
  return {
    count: scores.length,
    average: scores.length ? scores.reduce<number>((s, x) => s + x, 0) / scores.length : null,
  }
}
export function rate(lib: Library, key: string, person: string, stars: number): Library {
  const root = rootOf(key)
  const scores = { ...lib.ratings[root] }
  if (stars === 0) delete scores[person]
  else scores[person] = v.parse(v.picklist([1, 2, 3, 4, 5]), stars)
  const ratings = { ...lib.ratings }
  if (Object.keys(scores).length) ratings[root] = scores
  else delete ratings[root]
  return { ...lib, ratings }
}
export function keepMembers(library: Library | undefined, ids: string[]) {
  if (!library) return
  const ratings: Library['ratings'] = {}
  for (const [dish, people] of Object.entries(library.ratings)) {
    const retained = Object.fromEntries(Object.entries(people).filter(([id]) => ids.includes(id)))
    if (Object.keys(retained).length) ratings[dish] = retained
  }
  return { ...library, ratings }
}
