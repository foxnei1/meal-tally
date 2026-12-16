import { familyServing, familyConflicts } from './family'
import type Fraction from 'fraction.js'
import { addAmounts, exact, InputError, positive, q, zero } from './exact'
import type { Bag, Catalog, Grocery, Household, Plan, Week, Serving } from './types'
type Group = Pick<Bag, 'day' | 'ingredient' | 'recipe' | 'portions'> & {
  slot: number
  time: string
  individual: string
}

// Use code-point order for IDs so the result is independent of the device locale.
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
function groupOrder(a: Group, b: Group) {
  return (
    a.day - b.day ||
    cmp(a.ingredient, b.ingredient) ||
    cmp(a.recipe, b.recipe) ||
    a.slot - b.slot ||
    cmp(a.time, b.time) ||
    cmp(a.individual, b.individual)
  )
}

export function supplies(
  catalog: Catalog,
  week: Week,
  plans: Record<string, Plan>,
): Pick<Household, 'bags' | 'groceries'> {
  if (!['shared_dinner', 'individual'].includes(week.bagging)) throw new InputError('INVALID_BAGGING')
  const groups = new Map<string, Group>()
  const totals = new Map<string, Map<string, Fraction>>()
  function add(food: string, name: string, amount: Fraction) {
    const shares = totals.get(food) ?? new Map<string, Fraction>()
    shares.set(name, (shares.get(name) ?? zero()).add(amount))
    totals.set(food, shares)
  }
  const dinnerTimes: string[] = []
  const lead = plans[week.lead]
  function include(
    name: string,
    day: number,
    slot: number,
    { recipe, quantities }: Serving,
    time: string,
    canShare: boolean,
  ) {
    for (const [ingredient, qty] of Object.entries(quantities)) {
      if (!qty) continue
      const food = catalog.ingredients[ingredient]
      if (food.yield === undefined) {
        add(ingredient, name, q(qty))
        continue
      }
      const share = slot === 2 && week.bagging === 'shared_dinner' && canShare
      const individual = share ? '' : name
      const key = JSON.stringify([day, ingredient, recipe, slot, time, individual])
      const group: Group = groups.get(key) ?? {
        day,
        ingredient,
        recipe,
        slot,
        time,
        individual,
        portions: {},
      }
      group.portions[name] = qty
      groups.set(key, group)
    }
  }
  for (const [name, plan] of Object.entries(plans)) {
    if (plan.status === 'infeasible') throw new InputError('INCOMPLETE_WEEK')
    const shared = name === week.lead || week.members[name].mode !== 'independent'
    plan.days.forEach((d, day) =>
      d.meals.forEach((s, slot) => {
        const time = plan.schedule.meal_times[day][slot]
        if (shared && slot === 2) {
          const leadTime = lead?.schedule.meal_times[day]?.[2]
          if (leadTime) dinnerTimes[day] = leadTime
          else if (!dinnerTimes[day] || time < dinnerTimes[day]) dinnerTimes[day] = time
        }
        include(name, day, slot, s, time, shared)
      }),
    )
  }
  // Share the kitchen batch with the lead's dinner, or the earliest participating
  // adult's dinner on a lead fast. Family-only meals still create a prep group.
  if (week.family)
    week.menu.forEach((row, day) => {
      if (familyConflicts(catalog, week, day).length) throw new InputError('EXCLUSION_CONFLICT')
      for (const [name, diner] of Object.entries(week.family!)) {
        for (const slot of diner.slots)
          include(
            name,
            day,
            slot,
            familyServing(catalog, row[slot], diner),
            dinnerTimes[day] ?? 'family',
            true,
          )
      }
    })
  const bags: Bag[] = []
  for (const { day, recipe, ingredient, portions, slot } of [...groups.values()].sort(groupOrder)) {
    const food = catalog.ingredients[ingredient],
      factor = positive(food.yield)
    if (factor.gt(1) || food.unit !== 'oz' || food.state !== 'cooked') throw new InputError('INVALID_YIELD')
    const cooked = addAmounts(Object.values(portions))
    const raw = cooked.div(factor).mul(2).ceil().div(2)
    bags.push({
      ...(slot === 3 ? { breakfast: true as const } : {}),
      day,
      recipe,
      ingredient,
      portions,
      raw: exact(raw),
      fish_warning: food.tags?.includes('fish') ?? false,
      schedule_status: 'NO_VERIFIED_SCHEDULE',
    })
    for (const [name, amount] of Object.entries(portions))
      add(ingredient, name, raw.mul(q(amount)).div(cooked))
  }
  const groceries: Record<string, Grocery> = {}
  for (const key of [...totals.keys()].sort()) {
    const amounts = totals.get(key)!
    const required = [...amounts.values()].reduce((x, y) => x.add(y), zero())
    const pack = catalog.ingredients[key].pack
    const size = pack === undefined ? null : positive(pack)
    const buy = size ? required.div(size).ceil().mul(size) : required
    groceries[key] = {
      shares: Object.fromEntries([...amounts].map(([id, v]) => [id, exact(v)])),
      required: exact(required),
      buy: exact(buy),
      surplus: exact(buy.sub(required)),
    }
  }
  return { bags, groceries }
}
