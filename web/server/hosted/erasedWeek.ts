import * as v from 'valibot'
import { buyAmount } from '../../src/app/pricing'
import { snapshotSchema, type Snapshot } from '../../src/data/history'
import { readableCatalog } from '../../src/domain/catalog/compatibility'
import { catalog } from '../../src/domain/catalog/generated'
import { addAmounts, exact, positive, q, zero } from '../../src/domain/nutrition/exact'
import type { Food } from '../../src/domain/nutrition/types'

// Only the database can supply this intermediate shape. The public write
// path still requires ordinary, fully reconciled snapshots.
const erasedWeek = v.strictObject({
  ...snapshotSchema.entries,
  catalog: readableCatalog,
  erased: v.literal(true),
  list: v.record(snapshotSchema.entries.list.key, v.strictObject({ checked: v.boolean() })),
  bags: v.array(v.omit(snapshotSchema.entries.bags.item, ['raw'])),
})

// Keep the saved plate quantities, times and grouping, including individual
// and shared bags. Replanning would alter the history of the remaining diners.
export function rebuildErasedWeek(row: unknown): unknown {
  if (!row || typeof row !== 'object' || !('erased' in row)) return row
  const { erased: _erased, list: checks, bags, editions, ...week } = v.parse(erasedWeek, row)
  const foods: Record<string, Food> = catalog.ingredients
  const used = new Set<string>()
  const totals = new Map<string, ReturnType<typeof zero>>()
  function add(id: string, amount: ReturnType<typeof zero>) {
    if (amount.gt(0)) totals.set(id, (totals.get(id) ?? zero()).add(amount))
  }
  for (const person of Object.values(week.people))
    for (const day of person.days)
      for (const meal of day.meals) {
        used.add(meal.recipe)
        for (const [id, value] of Object.entries(meal.quantities))
          if (foods[id].yield === undefined) add(id, q(value))
      }

  const rebuilt = bags.map((bag) => {
    const cooked = addAmounts(Object.values(bag.portions))
    // Half-ounce rounding applies separately to each original prep bag.
    const raw = cooked.div(positive(foods[bag.ingredient].yield)).mul(2).ceil().div(2)
    add(bag.ingredient, raw)
    return { ...bag, raw: exact(raw) }
  })
  const list: Snapshot['list'] = {}
  for (const [id, amount] of totals) {
    const food = foods[id]
    const required = exact(amount)
    list[id] = {
      required,
      // Historical rows never stored custom pack sizes.
      buy: buyAmount(required, food.pack ?? null),
      form: food.yield === undefined ? food.state : 'raw',
      unit: food.unit,
      checked: checks[id]?.checked ?? false,
    }
  }
  const retained = Object.fromEntries(Object.entries(editions ?? {}).filter(([key]) => used.has(key)))
  return {
    ...week,
    ...(Object.keys(retained).length ? { editions: retained } : {}),
    bags: rebuilt,
    list,
  }
}
