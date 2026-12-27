import { familyServing } from './family'
import type { Breakfast } from './types'
import type Fraction from 'fraction.js'
import { exact, InputError, integer, positive, q, zero } from './exact'
import type { Catalog, Day, Failure, Food, Line, Serving, Targets } from './types'

type Grid = { slot: number; key: string; values: Fraction[]; base: number; role: string }
function grid(slot: number, key: string, line: Line): Grid {
  if (typeof line !== 'object') return { slot, key, values: [positive(line, true)], base: 0, role: 'fixed' }
  const min = positive(line.min, true),
    step = positive(line.step)
  const size = q(line.max).sub(min).div(step),
    base = q(line.base).sub(min).div(step)
  if (
    size.d !== 1n ||
    base.d !== 1n ||
    base.lt(0) ||
    base.gt(size) ||
    !['carb_lever', 'fat_lever', 'protein_lever'].includes(line.role)
  )
    throw new InputError('INVALID_GRID')
  return {
    slot,
    key,
    base: integer(base.n),
    role: line.role,
    values: Array.from({ length: integer(size.n) + 1 }, (_, i) => min.add(step.mul(i))),
  }
}

function perUnit(food: Food) {
  if (!food.unit || !food.state) throw new InputError('INVALID_BASIS')
  const factor = positive(food.gPerUnit).div(100)
  return [
    positive(food.kcal, true).mul(factor),
    positive(food.protein, true).mul(factor).mul(1000),
    positive(food.fiber, true).mul(factor).mul(1000),
  ]
}

// Keep these unrounded for the distribution ring. Only the day is rounded by the solver.
export function mealEnergy(catalog: Catalog, meal: Serving) {
  return Object.entries(meal.quantities).reduce(
    (total, [key, amount]) => total.add(perUnit(catalog.ingredients[key])[0].mul(q(amount))),
    zero(),
  )
}

export function breakfastFor(catalog: Catalog, day: number, config: Breakfast) {
  const meal = familyServing(catalog, config.recipe, config)
  const totals = [zero(), zero(), zero()]
  for (const [key, amount] of Object.entries(meal.quantities)) {
    perUnit(catalog.ingredients[key]).forEach((v, j) => (totals[j] = totals[j].add(v.mul(q(amount)))))
  }
  return { day, meal, kcal: totals[0].valueOf(), protein: totals[1].valueOf(), fiber: totals[2].valueOf() }
}
// The ordinary weekly allowance also applies when comparing a capped
// plan to the original goal. It never increases a per-sitting limit.
export const weeklyToleranceKcal = 105

// Keep the original goal for display and comparison. A fixed breakfast
// contributes its own calories only on the day it is served.
export function capacity(p: Pick<Targets, 'limits' | 'breakfast'>, day: number) {
  if (!p.limits) return Infinity
  return p.limits.meal * 2 + p.limits.snack + (p.breakfast?.day === day ? Math.round(p.breakfast.kcal) : 0)
}
export function limited(p: Targets, day: number) {
  return p.targets[day] >= capacity(p, day)
}
// Keep the original grid whenever any regular portion fits. The cap is per
// serving here, so the same test also works for a doubled sitting.
function portionLines(catalog: Catalog, id: string, cap?: number) {
  const { lines, smallerPortion } = catalog.meals[id]
  if (!smallerPortion || cap === undefined) return lines
  const minimum = Object.entries(lines).reduce((sum, [key, line]) => {
    const amount = typeof line === 'object' ? line.min : line
    return sum.add(perUnit(catalog.ingredients[key])[0].mul(q(amount)))
  }, zero())
  return minimum.gt(q(cap)) ? { ...lines, [smallerPortion.food]: smallerPortion.amount } : lines
}

// A fast candidate filter for the menu generator. The published plan always
// goes through dayOptions and combine with exact quantities and rounding.
export function mealChoices(catalog: Catalog, id: string, cap?: number) {
  let picks = [{ kcal: 0, protein: 0, fiber: 0 }]
  const meal = catalog.meals[id]
  for (const [key, line] of Object.entries(portionLines(catalog, id, cap))) {
    const [kcal, protein, fiber] = perUnit(catalog.ingredients[key]).map((n) => n.valueOf())
    const values = grid(meal.slot, key, line).values.map((n) => n.valueOf())
    picks = picks.flatMap((prev) =>
      values.map((x) => ({
        kcal: prev.kcal + x * kcal,
        protein: prev.protein + x * protein,
        fiber: prev.fiber + x * fiber,
      })),
    )
  }
  return picks.sort((a, b) => a.kcal - b.kcal)
}

function lcm(a: bigint, b: bigint) {
  let x = a,
    y = b
  while (y !== 0n) [x, y] = [y, x % y]
  return (a / x) * b
}

function compare(a: number[], b: number[]) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

type PortionChoice = { day: Day; score: number[]; positions: number[] }
type Options = Map<number, PortionChoice>
export type Bands = [Options, Options]
type Daily = { bands: Bands } | { failure: Failure }

function makeDay(
  p: Targets,
  index: number,
  meals: Serving[],
  kcal: number,
  protein: number,
  fiber: number,
): Day {
  const target = p.targets[index]
  return {
    meals,
    kcal,
    protein_mg: protein,
    fiber_mg: fiber,
    delta_kcal: kcal - target,
    delta_protein_mg: protein - (target ? p.protein_floor_mg : 0),
    delta_fiber_mg: fiber - (target ? p.fiber_floor_mg : 0),
  }
}

export function dayOptions(
  catalog: Catalog,
  menu: string[],
  p: Targets,
  index: number,
  refeed: boolean,
  feast: boolean,
  second?: 0 | 1,
): Daily {
  const target = p.targets[index],
    protein = p.protein_floor_mg,
    fiber = p.fiber_floor_mg
  const bands: Bands = [new Map(), new Map()]
  if (!target) {
    const empty = { day: makeDay(p, index, [], 0, 0, 0), score: [0, 0, 0, 0, 0, 0], positions: [] }
    for (const band of bands) band.set(0, empty)
    return { bands }
  }
  const constrained = limited(p, index)
  const aim = Math.min(target, capacity(p, index))
  const breakfast = p.breakfast?.day === index ? p.breakfast.meal : undefined
  const lines = menu.flatMap((recipe, slot) => {
    const cap = p.limits && slot === 1 ? p.limits.snack / (slot === second ? 2 : 1) : undefined
    const items = portionLines(catalog, recipe, cap)
    return Object.keys(items)
      .sort()
      .map((key) => {
        const line = grid(slot, key, items[key])
        if (slot === second) line.values = line.values.map((value) => value.mul(2))
        return line
      })
  })
  if (breakfast)
    for (const [key, value] of Object.entries(breakfast.quantities))
      lines.push({ slot: 3, key, role: 'fixed', values: [q(value)], base: 0 })
  const fixed = [zero(), zero(), zero(), zero()]
  // Scale the grid once to a common integer denominator before enumerating combinations.
  const base = [zero(), zero(), zero()]
  const variables: Grid[] = []
  const choices: Fraction[][][] = []
  for (const line of lines) {
    const unit = perUnit(catalog.ingredients[line.key])
    if (line.values.length === 1) {
      if (p.limits) fixed[line.slot] = fixed[line.slot].add(unit[0].mul(line.values[0]))
      unit.forEach((n, j) => {
        base[j] = base[j].add(n.mul(line.values[0]))
      })
    } else {
      variables.push(line)
      choices.push(line.values.map((value) => unit.map((n) => n.mul(value))))
    }
  }
  const den = [...base, ...fixed, ...choices.flat(2)].reduce((d, v) => lcm(d, v.d), 1n)
  const scale = (f: Fraction) => f.n * (den / f.d)
  const round = (n: bigint) => integer((n * 2n + den) / (2n * den))
  const room = p.limits
    ? fixed.map((value, i) => BigInt(i === 1 ? p.limits!.snack : p.limits!.meal) * den - scale(value))
    : undefined
  const start = base.map(scale),
    rows = choices.map((row) => row.map((opt) => opt.map(scale)))
  if (room) {
    // Include adjustable ingredients at their smallest portions. For a
    // repeat serving the values above already include both plates.
    const left = room.slice()
    variables.forEach((line, i) => {
      left[line.slot] -= rows[i][0][0]
    })
    const slot = left.findIndex((n) => n < 0n)
    if (slot >= 0) {
      const limit = slot === 1 ? p.limits!.snack : p.limits!.meal
      const minimum_kcal = limit + integer((den - 1n - left[slot]) / den)
      return { failure: { code: 'MEAL_LIMIT', slot, minimum_kcal } }
    }
  }
  const bound = (j: number, high = true) =>
    round(rows.reduce((v, row) => v + row[high ? row.length - 1 : 0][j], start[j]))
  const low = bound(0, false),
    high = bound(0),
    maxProtein = bound(1),
    maxFiber = bound(2)
  if (maxProtein * 100 < protein * 95) return { failure: { code: 'PROTEIN_MAX', bound_mg: maxProtein } }
  if (maxFiber * 100 < fiber * 88) return { failure: { code: 'FIBER_MAX', bound_mg: maxFiber } }
  if (low > aim + 50) return { failure: { code: 'MIN_ENERGY', bound_kcal: low } }
  if (!room && high < aim - 50) return { failure: { code: 'MAX_ENERGY', bound_kcal: high } }

  const positions: number[] = []
  let lowest = high,
    highest = -Infinity
  function visit(
    j: number,
    e: bigint,
    pro: bigint,
    fib: bigint,
    moved: number,
    carbs: number,
    fats: number,
  ) {
    if (j < rows.length) {
      const line = variables[j]
      for (let k = 0; k < rows[j].length; k++) {
        const [de, dp, df] = rows[j][k]
        if (room) {
          if (room[line.slot] < de) break
          room[line.slot] -= de
        }
        positions[j] = k
        visit(
          j + 1,
          e + de,
          pro + dp,
          fib + df,
          moved + Math.abs(k - line.base),
          carbs - (refeed && line.role === 'carb_lever' ? k : 0),
          fats - (feast && line.role === 'fat_lever' ? k : 0),
        )
        if (room) room[line.slot] += de
      }
      return
    }
    const proteinMg = round(pro),
      fiberMg = round(fib)
    if (proteinMg * 100 < protein * 95 || fiberMg * 100 < fiber * 88) return
    const kcal = round(e),
      error = Math.abs(kcal - aim)
    lowest = Math.min(lowest, kcal)
    highest = Math.max(highest, kcal)
    if (error > 50) return
    const score = [
      Math.max(protein - proteinMg, 0),
      Math.max(fiber - fiberMg, 0),
      error,
      moved,
      carbs,
      fats,
    ]
    const old = bands[1].get(kcal)
    // Traversal is lexicographic, so an exact tie keeps the earlier quantity vector.
    if (old && compare(score, old.score) >= 0) return
    const meals: Serving[] = menu.map((recipe) => ({ recipe, quantities: {} }))
    if (breakfast) meals.push({ recipe: breakfast.recipe, quantities: {} })
    if (second !== undefined) meals[second].count = 2
    let cursor = 0
    for (const line of lines) {
      const k = line.values.length === 1 ? 0 : positions[cursor++]
      meals[line.slot].quantities[line.key] = exact(line.values[k])
    }
    const pick = {
      day: makeDay(p, index, meals, kcal, proteinMg, fiberMg),
      score,
      positions: positions.slice(),
    }
    bands[1].set(kcal, pick)
    if (error <= (constrained ? 50 : 15) && proteinMg >= protein && fiberMg >= fiber)
      bands[0].set(kcal, pick)
  }
  visit(0, start[0], start[1], start[2], 0, 0, 0)
  if (!bands[1].size && room) {
    if (highest === -Infinity) return { failure: { code: 'MEAL_LIMIT' } }
    if (highest < aim - 50) return { failure: { code: 'MEAL_LIMIT', maximum_kcal: highest } }
  }
  if (lowest > aim + 50) return { failure: { code: 'MIN_ENERGY_WITH_FLOORS', bound_kcal: lowest } }
  return bands[1].size ? { bands } : { failure: { code: 'NO_COMPATIBLE_PORTIONS' } }
}

type State = { score: number[]; positions: number[]; days: Day[] }
function search(options: Options[], budget: number, limit: number) {
  let states = new Map<number, State>([[0, { score: [0, 0, 0, 0, 0, 0], positions: [], days: [] }]])
  for (const [index, day] of options.entries()) {
    const rest = options.slice(index + 1)
    const low = budget - limit - rest.reduce((n, d) => n + Math.max(...d.keys()), 0)
    const high = budget + limit - rest.reduce((n, d) => n + Math.min(...d.keys()), 0)
    const next = new Map<number, State>()
    for (const [subtotal, prev] of states) {
      for (const [kcal, pick] of day) {
        const total = subtotal + kcal
        if (total < low || total > high) continue
        const old = next.get(total)
        const score = prev.score.map((n, i) => n + pick.score[i])
        const positions = prev.positions.concat(pick.positions)
        if (old && (compare(score, old.score) || compare(positions, old.positions)) >= 0) continue
        next.set(total, { score, positions, days: [...prev.days, pick.day] })
      }
    }
    states = next
  }
  let best: { rank: number[]; days: Day[] } | undefined
  for (const [total, state] of states) {
    const [protein, fiber, error, ...steps] = state.score
    const rank = [protein, fiber, error, Math.abs(total - budget), ...steps, ...state.positions]
    if (!best || compare(rank, best.rank) < 0) best = { rank, days: state.days }
  }
  return best?.days
}

export function combine(options: Options[], budget: number, limit: number) {
  if (options.some((day) => !day.size)) return
  // Keep every tie on the three leading additive costs. Fall back to all kcal
  // totals if a weekly limit forces a more expensive choice on some day.
  const preferred = options.map((day) => {
    const picks = [...day.values()]
    const best = picks.reduce((a, b) => (compare(a.score.slice(0, 3), b.score) < 0 ? a : b))
    return new Map(
      picks.filter((p) => compare(p.score.slice(0, 3), best.score) === 0).map((p) => [p.day.kcal, p]),
    )
  })
  return search(preferred, budget, limit) ?? search(options, budget, limit)
}
