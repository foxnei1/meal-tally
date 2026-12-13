import * as v from 'valibot'
import type { Calendar, PlannedWeek, Settings } from './calendar'
import { food, fmt, localTime } from './sample'
import { catalog } from '../domain/catalog/generated'
import { addAmounts, exact, q } from '../domain/nutrition/exact'
import { supplies } from '../domain/nutrition/grocery'
import { familyServing } from '../domain/nutrition/family'
import { date } from '../domain/nutrition/schedule'
import type { Amount, Bag, Food, Grocery, Week } from '../domain/nutrition/types'

const amount = v.union([
  v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  v.pipe(v.string(), v.maxLength(48), v.regex(/^[1-9]\d*\/[1-9]\d*$/)),
])
const item = v.strictObject({ form: v.string(), unit: v.string(), required: amount, buy: amount })
export const sunday = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d\d-\d\d$/),
  v.check((s) => date(s).dayOfWeek === 7),
)
export const shoppingSchema = v.record(sunday, v.record(v.picklist(Object.keys(catalog.ingredients)), item))
export type Shopping = v.InferOutput<typeof shoppingSchema>
type Purchase = v.InferOutput<typeof item>
export type Change = { start: string; id: string; before?: Purchase; after?: Purchase }
export const aisles = ['Produce', 'Protein', 'Dairy + eggs', 'Grains + pulses', 'Pantry']
export type Bagging = Week['bagging']
export const bagModes = { shared_dinner: 'Shared dinners', individual: 'Individual bags' }
export function purchase(id: string, row: Grocery): Purchase {
  const f: Food = food(id)
  return {
    form: f.yield === undefined ? f.state : 'raw',
    unit: f.unit,
    required: row.required,
    buy: row.buy,
  }
}
export function equalPurchase(a: Purchase, b: Purchase) {
  return (
    a.form === b.form && a.unit === b.unit && q(a.required).equals(b.required) && q(a.buy).equals(b.buy)
  )
}
export function checkedFor(data: PlannedWeek, shopping: Shopping) {
  const result: Shopping[string] = {}
  for (const [id, old] of Object.entries(shopping[data.week.week_start] ?? {})) {
    const row = data.groceries[id]
    if (row && equalPurchase(old, purchase(id, row))) result[id] = old
  }
  return result
}
export function reconcile(shopping: Shopping, dates: Calendar) {
  const next = { ...shopping }
  const changed: Change[] = []
  for (const data of dates.weeks) {
    const start = data.week.week_start
    if (!shopping[start]) continue
    const keep = checkedFor(data, shopping)
    for (const [id, before] of Object.entries(shopping[start])) {
      const row = data.groceries[id]
      if (!keep[id]) changed.push({ start, id, before, after: row ? purchase(id, row) : undefined })
    }
    if (Object.keys(keep).length) next[start] = keep
    else delete next[start]
  }
  return { next, changed }
}
export function toggleItem(shopping: Shopping, data: PlannedWeek, id: string, checked: boolean) {
  const start = data.week.week_start
  const updated = checkedFor(data, shopping)
  if (checked) updated[id] = purchase(id, data.groceries[id])
  else delete updated[id]
  return { ...shopping, [start]: updated }
}
export function bagPreview(data: PlannedWeek, bagging: Bagging) {
  if (data.week.bagging === bagging) return { data, changes: [] as Change[] }
  const week = { ...data.week, bagging }
  const { bags, groceries } = supplies(catalog, week, data.plans)
  const changes: Change[] = []
  for (const [id, row] of Object.entries(groceries)) {
    const before = purchase(id, data.groceries[id])
    const after = purchase(id, row)
    if (!equalPurchase(before, after)) changes.push({ start: week.week_start, id, before, after })
  }
  return { data: { ...data, week, bags: bags.length, prep: bags, groceries }, changes }
}
export function withBags(settings: Settings, data: PlannedWeek) {
  const baggingByWeek = { ...settings.baggingByWeek }
  const { week_start, bagging } = data.week
  if (bagging === settings.home.bagging) delete baggingByWeek[week_start]
  else baggingByWeek[week_start] = bagging
  return { ...settings, baggingByWeek }
}

export function quantity(value: Amount, unit: string) {
  const n = q(value)
  const text = 1000n % n.d === 0n ? fmt(n.valueOf()) : '≈' + fmt(n.valueOf())
  return text + ' ' + (unit === 'slice' && !n.equals(1) ? 'slices' : unit)
}
export function packText(id: string, row: Grocery) {
  const f: Food = food(id)
  if (!f.pack) return ''
  const count = q(row.buy).div(f.pack).valueOf()
  if (f.unit === 'each' && q(f.pack).equals(1)) return ''
  return fmt(count) + ' × ' + quantity(f.pack, f.unit)
}
export function itemRows(data: PlannedWeek, who = '') {
  return Object.entries(data.groceries)
    .filter(([, row]) => !who || Object.hasOwn(row.shares, who))
    .map(([id, row]) => {
      const { name, aisle } = food(id)
      const { form, unit } = purchase(id, row)
      const amount = quantity(who ? row.shares[who] : row.buy, unit)
      const parts: string[] = []
      if (!who) {
        if (q(row.surplus).gt(0))
          parts.push('Need ' + quantity(row.required, unit), quantity(row.surplus, unit) + ' extra')
        const packs = packText(id, row)
        if (packs) parts.push(packs)
      }
      return { id, name, aisle, form, amount, details: parts.join(' · '), row }
    })
    .sort((a, b) => aisles.indexOf(a.aisle) - aisles.indexOf(b.aisle) || a.name.localeCompare(b.name, 'en'))
}
export function groceryMarkdown(
  rows: ReturnType<typeof itemRows>,
  heading: string,
  checked: Shopping[string],
  personal: boolean,
) {
  const text = [
    '# ' + heading.replace(/[\r\n]/g, ' '),
    personal
      ? 'Contribution to household requirements. Package surplus stays with the household.'
      : 'Buy amounts include package rounding. Check actual package sizes.',
  ]
  let last = ''
  for (const r of rows) {
    if (last !== r.aisle) {
      last = r.aisle
      text.push('', '## ' + last)
    }
    text.push(
      '- ' +
        (personal ? '' : checked[r.id] ? '[x] ' : '[ ] ') +
        r.name +
        ' (' +
        r.form +
        ') — ' +
        r.amount +
        (r.details ? ' · ' + r.details : ''),
    )
  }
  return text.join('\n')
}

export function staples(data: PlannedWeek) {
  const keys = Object.keys(data.groceries).filter(
    (id) => food(id).aisle === 'Grains + pulses' && food(id).state === 'cooked',
  )
  const servingsByDay = data.week.menu.map((menu, day) => {
    const servings = Object.values(data.plans).flatMap((plan) =>
      plan.status === 'infeasible' ? [] : plan.days[day].meals,
    )
    for (const diner of Object.values(data.week.family ?? {})) {
      for (const slot of diner.slots) servings.push(familyServing(catalog, menu[slot], diner))
    }
    return servings
  })
  return keys.map((id) => {
    const days = servingsByDay.map((servings) =>
      exact(addAmounts(servings.map((s) => s.quantities[id] ?? 0))),
    )
    return { id, days, total: data.groceries[id].required }
  })
}
export function bagTime(data: PlannedWeek, bag: Bag) {
  const id = Object.keys(bag.portions).find((key) => data.plans[key])
  const slot = catalog.meals[bag.recipe as keyof typeof catalog.meals].slot
  if (id) return localTime(data.plans[id].schedule.meal_times[bag.day][slot])
  return 'Family dinner'
}
export function ratio(bag: Bag) {
  const values = Object.values(bag.portions).map((n) => q(n))
  const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b))
  const scale = values.reduce((d, x) => (d * x.d) / gcd(d, x.d), 1n)
  const nums = values.map((v) => (v.n * scale) / v.d)
  const common = nums.reduce(gcd)
  return nums.map((x) => x / common).join(' : ')
}
