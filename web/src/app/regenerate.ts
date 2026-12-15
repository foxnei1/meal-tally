import { catalogFor, latest } from '../domain/catalog/library'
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
import { sourceFor } from './swaps'

export type RegenerateOptions = {
  scope: 'portions' | 'week' | 'rotation' | 'repair'
  week: number
  keepSwaps: boolean
  allowSeconds: boolean
  seed?: number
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
function search(options: RegenerateOptions, settings: Settings) {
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
  const used = new Map<string, number>()
  const recent = new Map<string, string[]>()
  function remember(source: string, row: MenuRow) {
    for (const meal of row) used.set(source + meal, (used.get(source + meal) ?? 0) + 1)
    recent.set(source, row)
  }
  function select(data: PlannedWeek, day: number, settings: Settings, mode: RegenerateOptions['scope']) {
    const { week, plans } = data
    const date = plans[week.lead].dates[day]
    const edits = settings.swaps?.filter((s) => s.day === date) ?? []
    const index = data.first + day
    const shared = Object.keys(plans).filter((id) => sourceFor(week, 0, id) === 'household')
    const personal = Object.keys(plans).filter((id) => !shared.includes(id))
    const trial = (source: string, ids: string[]) => {
      const base = menuRow({ ...settings, swaps: [] }, settings.menu[index], date, source, index)
      const current = source === 'household' ? week.menu[day] : week.members[source].menu![day]
      const sharedDinner = source !== 'household' && week.members[source].mode === 'dinner_only'
      const pinned = slots.map((_, slot) =>
        sharedDinner && slot === 2
          ? undefined
          : edits.find((s) => s.slot === slot && s.source === source)?.recipe,
      )
      const allowed = slots.map((list, slot) => {
        const exclude = ids.flatMap((id) => (plans[id].targets[day] ? week.members[id].exclude : []))
        if (source === 'household') {
          for (const diner of Object.values(week.family ?? {}))
            if (diner.slots.includes(slot)) exclude.push(...diner.exclude)
          if (slot === 2)
            for (const id of personal)
              if (week.members[id].mode === 'dinner_only' && plans[id].targets[day])
                exclude.push(...week.members[id].exclude)
        }
        const dish = sharedDinner && slot === 2 ? week.menu[day][slot] : current[slot]
        const fixed = pinned[slot] ?? (mode === 'portions' ? dish : undefined)
        return (fixed ? [fixed] : list).filter((key) => !excludedIngredient(catalog, key, exclude))
      })
      const prices = new Map<string, number>()
      for (const [slot, list] of allowed.entries())
        for (const key of list) {
          const same = key === current[slot]
          const cost =
            mode === 'repair' || mode === 'portions'
              ? same
                ? 0
                : 1000
              : (same ? 40 : 0) +
                (recent.get(source)?.includes(key) ? 100 : 0) +
                (used.get(source + key) ?? 0) * (slot === 2 ? 18 : 5)
          prices.set(key, cost + random() * 3)
        }
      const candidates: { row: MenuRow; cost: number }[] = []
      for (const a of allowed[0])
        for (const b of allowed[1])
          for (const c of allowed[2])
            candidates.push({ row: [a, b, c], cost: prices.get(a)! + prices.get(b)! + prices.get(c)! })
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
        test,
        unpin: (row: MenuRow) =>
          row.map((key, slot) => (mode === 'portions' || pinned[slot] ? base[slot] : key)) as MenuRow,
      }
    }
    const main = trial('household', shared)
    const others = personal.map((id) => ({ id, ...trial(id, [id]) }))
    for (const strict of [true, false])
      for (const seconds of options.allowSeconds ? [false, true] : [false]) {
        // When dinner is shared, only its recipe couples a personal menu to the lead.
        const matches = new Map<string, Pick | null>()
        for (const { row } of main.candidates) {
          const chosen = main.test(row, strict, seconds)
          if (!chosen) continue
          const picks: Record<string, Pick> = { household: chosen }
          for (const person of others) {
            const dinner = week.members[person.id].mode === 'dinner_only' ? row[2] : ''
            const key = person.id + '/' + dinner
            if (!matches.has(key)) {
              let candidate: Pick | undefined
              for (const item of person.candidates) {
                if (dinner && item.row[2] !== dinner) continue
                candidate = person.test(item.row, strict, seconds)
                if (candidate) break
              }
              matches.set(key, candidate ?? null)
            }
            const found = matches.get(key)
            if (!found) break
            picks[person.id] = found
          }
          if (Object.keys(picks).length !== others.length + 1) continue
          const result: GeneratedDay = { rows: { household: main.unpin(row) }, extra: { ...chosen.extra } }
          for (const person of others) {
            const pick = picks[person.id]
            result.rows[person.id] = person.unpin(pick.row)
            Object.assign(result.extra, pick.extra)
          }
          for (const [source, pick] of Object.entries(picks)) remember(source, pick.row)
          return result
        }
      }
  }
  return select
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
  const select = search(options, settings)
  if (scope !== 'week') {
    const regular = { ...settings, generated: { ...generated }, swaps: [], exceptions: {} }
    for (const iso of selected) delete regular.generated[iso]
    const regularDates = calendar(today, regular)
    for (const w of regularDates.weeks) {
      for (let day = 0; day < 7; day++) {
        const iso = w.plans[w.week.lead].dates[day]
        const key = 'r' + (w.first + day)
        const row = select(w, day, regular, scope)
        if (row) apply(key, row)
        if (scope === 'rotation') delete generated[iso]
      }
    }
  }
  const candidate = calendar(today, settings)
  for (const w of candidate.weeks) {
    if (scope === 'week' && w.week.week_start !== which[0].week.week_start) continue
    if ((scope === 'rotation' || scope === 'repair') && w.status === 'optimal') continue
    for (let day = 0; day < 7; day++) {
      const iso = w.plans[w.week.lead].dates[day]
      const row = select(w, day, settings, scope === 'rotation' ? 'repair' : scope)
      if (!row) continue
      if (scope === 'portions' && !generated[iso]) {
        const regular = generated['r' + (w.first + day)]
        if (Object.keys(w.plans).every((id) => row.extra[id] === regular?.extra[id])) continue
        generated[iso] = { rows: regular?.rows ?? row.rows, extra: row.extra }
      } else apply(iso, row)
    }
  }
  if (!Object.keys(generated).length) delete settings.generated
  return { settings, dates: calendar(today, settings) }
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
