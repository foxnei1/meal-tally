import { dayNumber, match, mealsOn, remember, swapRanking, type History } from './preferences'
import { catalogFor, latest, rootOf } from '../domain/catalog/library'
import { catalog as seedCatalog } from '../domain/catalog/generated'
import { excludedIngredient } from '../domain/nutrition/family'
import { mealChoices, limited, capacity } from '../domain/nutrition/scaler'
import type { Targets } from '../domain/nutrition/types'
import {
  calendar,
  menuRow,
  type Calendar,
  type Generated,
  type GeneratedDay,
  type MenuRow,
  type PlannedWeek,
  type Settings,
} from './calendar'
import { resolve } from '../domain/nutrition/household'
import { diners, previewSwap, sourceFor, type Selection } from './swaps'

export type RegenerateOptions = {
  scope: 'portions' | 'week' | 'rotation' | 'repair'
  week: number
  keepSwaps: boolean
  allowSeconds: boolean
  seed?: number
  useRatings?: boolean
  replaceConflictingSwaps?: boolean
}
export type Proposal = { settings: Settings; dates: Calendar }
// Nutrition per recipe is independent of the diner. Binary search narrows
// the dinner grid to the reachable calorie band for each meal/snack pair.
function fits(
  choices: (id: string, max?: number) => ReturnType<typeof mealChoices>,
  row: MenuRow,
  p: Targets,
  day: number,
  second: 0 | 1 | undefined,
  strict: boolean,
) {
  const x = second === 0 ? 2 : 1,
    y = second === 1 ? 2 : 1
  const breakfast = p.breakfast?.day === day ? p.breakfast : undefined
  if (p.limits && breakfast && breakfast.kcal > p.limits.meal) return false
  const first = choices(row[0], p.limits && p.limits.meal / x)
  const snack = choices(row[1], p.limits && p.limits.snack / y)
  const dinner = choices(row[2], p.limits?.meal)
  if (!first.length || !snack.length || !dinner.length) return false
  const margin = strict && !limited(p, day) ? 15 : 50
  const aim = Math.min(p.targets[day], capacity(p, day)) - (breakfast?.kcal ?? 0)
  const min = aim - margin - 0.5000001,
    max = aim + margin + 0.5000001
  const protein = Math.ceil((p.protein_floor_mg * (strict ? 100 : 95)) / 100) - 0.5000001
  const fiber = Math.ceil((p.fiber_floor_mg * (strict ? 100 : 88)) / 100) - 0.5000001
  if (
    first[0].kcal * x + snack[0].kcal * y + dinner[0].kcal > max ||
    first.at(-1)!.kcal * x + snack.at(-1)!.kcal * y + dinner.at(-1)!.kcal < min
  )
    return false
  for (const a of first)
    for (const b of snack) {
      const sum = a.kcal * x + b.kcal * y
      let lo = 0,
        hi = dinner.length
      while (lo < hi) {
        const middle = (lo + hi) >>> 1
        if (dinner[middle].kcal + sum < min) lo = middle + 1
        else hi = middle
      }
      for (let i = lo; i < dinner.length; i++) {
        const d = dinner[i]
        if (d.kcal + sum > max) break
        if (
          a.protein * x + b.protein * y + d.protein + (breakfast?.protein ?? 0) >= protein &&
          a.fiber * x + b.fiber * y + d.fiber + (breakfast?.fiber ?? 0) >= fiber
        )
          return true
      }
    }
  return false
}

type Pick = { row: MenuRow; extra: GeneratedDay['extra'] }
function search(options: RegenerateOptions, settings: Settings, history: History) {
  const editions = settings.library?.editions
  const catalog = catalogFor(editions)
  const active = [...Object.keys(seedCatalog.meals), ...latest(editions).values()]
  const slots = [0, 1, 2].map((slot) => active.filter((id) => catalog.meals[id].slot === slot))
  const grids = new Map<string, ReturnType<typeof mealChoices>>()
  function choices(id: string, max?: number): ReturnType<typeof mealChoices> {
    if (max !== undefined) {
      const key = id + ':' + max
      if (!grids.has(key))
        grids.set(
          key,
          choices(id).filter((m) => m.kcal <= max + 1e-8),
        )
      return grids.get(key)!
    }
    if (!grids.has(id)) grids.set(id, mealChoices(catalog, id))
    return grids.get(id)!
  }
  const cache = new Map<string, boolean>()
  let seed = options.seed ?? Math.floor(Math.random() * 0xffffffff)
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  type Attempt = 'current' | 'locked' | 'replace'
  function find(
    data: PlannedWeek,
    day: number,
    settings: Settings,
    mode: RegenerateOptions['scope'],
    attempt: Attempt,
  ) {
    const { week, plans } = data
    const date = plans[week.lead].dates[day]
    const edits = settings.swaps?.filter((s) => s.day === date) ?? []
    const ordinal = dayNumber(date)
    const index = data.first + day
    const shared = Object.keys(plans).filter((id) => sourceFor(week, 0, id) === 'household')
    const personal = Object.keys(plans).filter((id) => !shared.includes(id))

    const trial = (source: string, ids: string[]) => {
      const base = menuRow({ ...settings, swaps: [] }, settings.menu[index], date, source, index)
      const current = source === 'household' ? week.menu[day] : week.members[source].menu![day]
      const sharedDinner = source !== 'household' && week.members[source].mode === 'dinner_only'
      const pinned = slots.map(
        (_, slot) =>
          edits.find(
            (s) => s.slot === slot && s.source === (sharedDinner && slot === 2 ? 'household' : source),
          )?.recipe,
      )
      // Use the same table as the swap screen. A dinner-only adult
      // participates in the shared dinner exactly once.
      const tables = slots.map((_, slot) => diners(data, { index: 0, source, slot, day }))
      const allowed = slots.map((list, slot) => {
        const exclude = tables[slot].flatMap((id) => (week.members[id] ?? week.family![id]).exclude)
        const dish = sharedDinner && slot === 2 ? week.menu[day][slot] : current[slot]
        const fixed =
          attempt === 'current' || mode === 'portions'
            ? dish
            : attempt === 'replace'
              ? undefined
              : pinned[slot]
        // An existing approved version can stay on a repaired day even if
        // a newer edition is available for newly generated menus.
        const pool = mode === 'repair' && !list.includes(dish) ? [dish, ...list] : list
        return (fixed ? [fixed] : pool).filter((key) => !excludedIngredient(catalog, key, exclude))
      })
      const costs = new Map<string, number>()
      for (const [slot, list] of allowed.entries())
        for (const key of list) {
          const people = tables[slot]
          const same = rootOf(key) === rootOf(current[slot])
          const ranking = match(
            settings.library,
            { key, people, day: ordinal },
            history,
            options.useRatings,
          )
          const keep = mode === 'repair' || mode === 'portions'
          // In a repair, protect manual choices before minimizing the other changes.
          const changeCost = pinned[slot] ? 1_000_000 : 1_000
          const changed = key !== (pinned[slot] ?? current[slot])
          const cost = keep ? (changed ? changeCost : 0) : same ? 8 : 0
          // The household row already accounts for a shared dinner.
          costs.set(key, sharedDinner && slot === 2 ? 0 : cost - ranking.score + random() * 3)
        }
      const candidates: { row: MenuRow; cost: number }[] = []
      for (const a of allowed[0])
        for (const b of allowed[1])
          for (const c of allowed[2])
            candidates.push({ row: [a, b, c], cost: costs.get(a)! + costs.get(b)! + costs.get(c)! })
      candidates.sort((a, b) => a.cost - b.cost)
      function test(row: MenuRow, strict: boolean, seconds: boolean): Pick | undefined {
        const extra: GeneratedDay['extra'] = {}
        for (const id of ids) {
          const p = plans[id]
          if (!p.targets[day]) continue
          const key = [
            ...row,
            p.targets[day],
            p.protein_floor_mg,
            p.fiber_floor_mg,
            strict,
            p.limits?.meal,
            p.limits?.snack,
            p.breakfast?.day === day ? p.breakfast.meal.recipe : '',
            p.breakfast?.day === day ? p.breakfast.kcal : '',
          ].join('/')
          const legal = (second?: 0 | 1) => {
            const k = key + '/' + second
            if (!cache.has(k)) cache.set(k, fits(choices, row, p, day, second, strict))
            return cache.get(k)
          }
          if (legal()) continue
          if (!seconds) return
          if (legal(1)) extra[id] = 1
          else if (legal(0)) extra[id] = 0
          else return
        }
        return { row, extra }
      }
      return {
        candidates,
        tables,
        test,
        unpin: (row: MenuRow) =>
          row.map((key, slot) =>
            mode === 'portions' || key === pinned[slot] || (mode === 'repair' && sharedDinner && slot === 2)
              ? base[slot]
              : key,
          ) as MenuRow,
      }
    }
    const main = trial('household', shared)
    const others = personal.map((id) => ({ id, ...trial(id, [id]) }))
    for (const strict of attempt === 'current' ? [true] : [true, false])
      for (const seconds of options.allowSeconds ? [false, true] : [false]) {
        // When dinner is shared, only its recipe couples a personal menu to the lead.
        const matches = new Map<string, (Pick & { cost: number }) | null>()
        const lowerBound = others.reduce((sum, other) => sum + (other.candidates[0]?.cost ?? 0), 0)
        const tried = new Set<string>()
        let best: { cost: number; picks: Record<string, Pick> } | undefined
        for (const { row, cost } of main.candidates) {
          if (best && cost + lowerBound >= best.cost) break
          if (tried.has(row[2])) continue
          const chosen = main.test(row, strict, seconds)
          if (!chosen) continue
          // All remaining rows for this dinner cost at least as much.
          tried.add(row[2])
          const picks: Record<string, Pick> = { household: chosen }
          let total = cost
          for (const person of others) {
            const dinner = week.members[person.id].mode === 'dinner_only' ? row[2] : ''
            const key = person.id + '/' + dinner
            if (!matches.has(key)) {
              matches.set(key, null)
              for (const item of person.candidates) {
                if (dinner && item.row[2] !== dinner) continue
                const candidate = person.test(item.row, strict, seconds)
                if (candidate) {
                  matches.set(key, { ...candidate, cost: item.cost })
                  break
                }
              }
            }
            const found = matches.get(key)
            if (!found) break
            total += found.cost
            picks[person.id] = found
          }
          if (Object.keys(picks).length === others.length + 1 && (!best || total < best.cost))
            best = { cost: total, picks }
        }
        if (!best) continue
        const result: GeneratedDay = { rows: {}, extra: {} }
        for (const [source, pick] of Object.entries(best.picks)) {
          const menu = source === 'household' ? main : others.find((other) => other.id === source)!
          result.rows[source] = menu.unpin(pick.row)
          Object.assign(result.extra, pick.extra)
          pick.row.forEach((key, slot) =>
            remember(history, { key, people: menu.tables[slot], day: ordinal }),
          )
        }
        if (attempt === 'replace') {
          // Only release assignments that could not stay in the matched row.
          settings.swaps = settings.swaps?.filter(
            (s) =>
              s.day !== date ||
              !best.picks[s.source] ||
              sourceFor(week, s.slot, s.source) !== s.source ||
              best.picks[s.source].row[s.slot] === s.recipe,
          )
        }
        return result
      }
  }
  return function select(
    data: PlannedWeek,
    day: number,
    settings: Settings,
    mode: RegenerateOptions['scope'],
  ) {
    const { week, plans } = data
    const date = plans[week.lead].dates[day]
    for (const [id, plan] of Object.entries(plans))
      if (plan.breakfast?.day === day)
        remember(history, { key: plan.breakfast.meal.recipe, people: [id], day: dayNumber(date) })
    const attempt = (pass: Attempt) => find(data, day, settings, mode, pass)
    if (mode === 'repair') {
      const sameDishes = attempt('current')
      if (sameDishes) return sameDishes
    }
    const matched = attempt('locked')
    if (
      matched ||
      mode !== 'repair' ||
      !options.replaceConflictingSwaps ||
      !settings.swaps?.some((s) => s.day === date)
    )
      return matched
    return attempt('replace')
  }
}

// Individually valid days can all miss in the same direction. Try a
// different dish at each unlocked sitting before reporting weekly drift.
// Check inexpensive daily bounds first, then run the full household solver.
function retryDrift(w: PlannedWeek, options: RegenerateOptions, settings: Settings, generated: Generated) {
  const failures = Object.entries(w.plans).filter(([, p]) => p.status === 'infeasible')
  if (
    w.conflicts.length ||
    !failures.length ||
    failures.some(([, p]) => p.status === 'infeasible' && p.reason.code !== 'WEEKLY_DRIFT')
  )
    return false
  const catalog = catalogFor(w.week.editions)
  const cache = new Map<string, ReturnType<typeof mealChoices>>()
  const choices = (id: string, max = Infinity) => {
    if (!cache.has(id)) cache.set(id, mealChoices(catalog, id))
    return cache.get(id)!.filter((item) => item.kcal <= max + 1e-8)
  }
  const [person, plan] = failures[0]
  const candidates: { selection: Selection; key: string; rank: number }[] = []
  for (const [day, iso] of plan.dates.entries()) {
    if (!plan.targets[day]) continue
    for (const slot of [0, 1, 2]) {
      const source = sourceFor(w.week, slot, person)
      if (settings.swaps?.some((s) => s.day === iso && s.slot === slot && s.source === source)) continue
      const selection = { day, slot, source, index: 0 }
      const people = diners(w, selection)
      const exclude = people.flatMap((id) => (w.week.members[id] ?? w.week.family![id]).exclude)
      let rank = 0
      for (const { key } of swapRanking(w, selection, settings.library, options.useRatings)) {
        if (excludedIngredient(catalog, key, exclude)) continue
        if (
          !people.every((id) => {
            const p = w.plans[id]
            if (!p) return true
            const row = resolve(catalog, w.week, id, day)
            if (!Array.isArray(row)) return false
            row[slot] = key
            return fits(choices, row as MenuRow, p, day, w.week.members[id].second?.[day], false)
          })
        )
          continue
        candidates.push({ selection, key, rank: rank++ })
        if (rank === 3) break
      }
    }
  }
  // Give each sitting a turn. Bound the fallback at 3 trials per slot.
  for (const { selection, key } of candidates.sort((a, b) => a.rank - b.rank)) {
    const trial = previewSwap(w, selection, key)
    if (trial.status !== 'optimal' && trial.status !== 'approximate') continue
    const { day, slot, source } = selection
    const iso = plan.dates[day],
      index = w.first + day,
      regular = 'r' + index
    const dated =
      options.scope === 'week' ||
      generated[iso] ||
      settings.exceptions[w.week.week_start] ||
      settings.swaps?.some((s) => plan.dates.includes(s.day))
    const current = generated[iso] ?? generated[regular]
    const row = menuRow({ ...settings, swaps: [] }, settings.menu[index], iso, source, index) as MenuRow
    row[slot] = key
    const household = menuRow(
      { ...settings, swaps: [] },
      settings.menu[index],
      iso,
      'household',
      index,
    ) as MenuRow
    generated[dated ? iso : regular] = {
      rows: { household, ...current?.rows, [source]: row },
      extra: current?.extra ?? {},
    }
    return true
  }
  return false
}

// One week is a dated override. For a rotation, solve the usual schedules
// first so a one-off swap or fast never becomes part of the repeating menu.
export function regenerate(base: Proposal, options: RegenerateOptions): Proposal {
  const { scope } = options
  const { dates } = base
  const which = scope === 'week' ? [dates.weeks[options.week]] : dates.weeks
  if (!which[0]) throw new Error('Choose a week to regenerate.')
  const first = dates.weeks[0]
  const today = first.plans[first.week.lead].dates[dates.todayIndex]
  const selected = new Set(which.flatMap((w) => w.plans[w.week.lead].dates))
  const generated: Generated = { ...base.settings.generated }
  const settings: Settings = { ...base.settings, generated }
  if (scope !== 'portions' && !options.keepSwaps)
    settings.swaps = settings.swaps?.filter((s) => !selected.has(s.day))
  // Only the serving counts can change in a portions preview. Keep the
  // original menu sources, including offset menus under a dated swap.
  function apply(key: string, row: GeneratedDay) {
    if (scope !== 'portions') {
      generated[key] = row
      return
    }
    const inherited = generated[key]
    if (!inherited && !Object.keys(row.extra).length) return
    generated[key] = { rows: inherited?.rows ?? row.rows, extra: row.extra }
  }
  if (!options.allowSeconds) {
    for (const w of which)
      for (const [day, iso] of w.plans[w.week.lead].dates.entries()) {
        const key = 'r' + (w.first + day)
        const existing = generated[iso] ?? generated[key]
        if (existing && Object.keys(existing.extra).length && (scope === 'week' || generated[iso]))
          generated[iso] = { ...existing, extra: {} }
        if (scope !== 'week' && generated[key]) generated[key] = { ...generated[key], extra: {} }
      }
  }
  const history: History = new Map()
  const select = search(options, settings, history)
  if (scope !== 'week') {
    const regular = { ...settings, generated: { ...generated }, swaps: [], exceptions: {} }
    for (const iso of selected) delete regular.generated[iso]
    const regularDates = calendar(today, regular)
    for (const w of regularDates.weeks) {
      for (let day = 0; day < 7; day++) {
        const iso = w.plans[w.week.lead].dates[day]
        const key = 'r' + (w.first + day)
        if (scope === 'repair' && w.status === 'optimal') {
          for (const meal of mealsOn(w, day)) remember(history, { ...meal, day: dayNumber(iso) })
          continue
        }
        const row = select(w, day, regular, scope)
        if (row) apply(key, row)
        if (scope === 'rotation') delete generated[iso]
      }
    }
  }
  // The repeating menu is independent of dated exceptions. Rank exceptional
  // dates with the actual diners even if the regular menu would also fit.
  history.clear()
  const candidate = calendar(today, settings)
  for (const w of candidate.weeks) {
    const selectedWeek = scope !== 'week' || w.week.week_start === which[0].week.week_start
    for (let day = 0; day < 7; day++) {
      const iso = w.plans[w.week.lead].dates[day]
      const changedDiners =
        scope === 'rotation' &&
        Object.entries(w.week.members).some(
          ([id, p]) => (p.fast === day) !== (settings.home.profiles[id].routine.fast === day),
        )
      const skip =
        !selectedWeek ||
        (!changedDiners && (scope === 'rotation' || scope === 'repair') && w.status === 'optimal')
      if (skip) {
        for (const meal of mealsOn(w, day)) remember(history, { ...meal, day: dayNumber(iso) })
        continue
      }
      const row = select(w, day, settings, scope === 'rotation' && !changedDiners ? 'repair' : scope)
      if (!row) continue
      if (scope === 'portions' && !generated[iso]) {
        const regular = generated['r' + (w.first + day)]
        if (Object.keys(w.plans).every((id) => row.extra[id] === regular?.extra[id])) continue
        generated[iso] = { rows: regular?.rows ?? row.rows, extra: row.extra }
      } else apply(iso, row)
    }
  }
  let result = calendar(today, settings)
  if (scope !== 'portions') {
    let changed = false
    for (const [index, w] of result.weeks.entries()) {
      if (scope === 'week' && index !== options.week) continue
      if (retryDrift(w, options, settings, generated)) changed = true
    }
    if (changed) result = calendar(today, settings)
  }
  if (!Object.keys(generated).length) delete settings.generated
  return { settings, dates: result }
}

export function pruneMenus(generated: Generated | undefined, settings: Settings) {
  if (!generated) return
  const valid = (id: string) => Object.hasOwn(settings.home.profiles, id)
  return Object.fromEntries(
    Object.entries(generated).map(([day, item]) => [
      day,
      {
        rows: Object.fromEntries(
          Object.entries(item.rows).filter(([id]) => id === 'household' || valid(id)),
        ),
        extra: Object.fromEntries(Object.entries(item.extra).filter(([id]) => valid(id))),
      },
    ]),
  )
}
