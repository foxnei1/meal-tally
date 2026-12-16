import { excludedIngredient, familyConflicts } from './family'
import { InputError, sum } from './exact'
import { preview, profile } from './schedule'
import { review } from './tdee'
import { dayOptions, combine, breakfastFor, limited, weeklyToleranceKcal, type Bands } from './scaler'
import { supplies } from './grocery'
import type { Catalog, Failure, Household, Plan, Week, Targets } from './types'

export function resolve(catalog: Catalog, week: Week, id: string, day: number): string[] | Failure {
  const person = week.members[id],
    mode = id === week.lead ? 'household' : person.mode
  if (!['household', 'dinner_only', 'independent'].includes(mode)) throw new InputError('INVALID_MODE')
  const ids: string[] = []
  for (let slot = 0; slot < 3; slot++) {
    const shared = mode === 'household' || (mode === 'dinner_only' && slot === 2)
    const row = (shared ? week : person).menu?.[day]
    const key = row?.[slot]
    if (!Array.isArray(row) || row.length > 3 || !key || catalog.meals[key]?.slot !== slot)
      return { code: 'MISSING_SLOT', slot }
    const ingredient = excludedIngredient(catalog, key, person.exclude)
    if (ingredient) return { code: 'EXCLUSION_CONFLICT', slot, ingredient }
    ids.push(key)
  }
  return ids
}

type Cancelled = (id: string, day: number) => boolean

function solveMember(
  catalog: Catalog,
  week: Week,
  id: string,
  p: Targets,
  cancelled?: Cancelled,
): Plan | null {
  const person = profile(week, id),
    options: Bands[] = []
  const fail = (failure: Failure, day: number | null): Plan => ({
    ...p,
    status: 'infeasible',
    reason: { ...failure, day },
  })
  const refeed = person.refeed === undefined ? 2 : person.refeed
  if (person.breakfast && refeed !== null) {
    const { recipe } = person.breakfast
    if (!(catalog.meals[recipe]?.slot < 2)) return fail({ code: 'MISSING_SLOT', slot: 3 }, refeed)
    const ingredient = excludedIngredient(catalog, recipe, person.exclude)
    if (ingredient) return fail({ code: 'EXCLUSION_CONFLICT', ingredient, slot: 3 }, refeed)
    p = { ...p, breakfast: breakfastFor(catalog, refeed, person.breakfast) }
  }
  for (const [i, target] of p.targets.entries()) {
    if (cancelled?.(id, i)) return null
    const menu = target ? resolve(catalog, week, id, i) : []
    if (!Array.isArray(menu)) return fail(menu, i)
    const daily = dayOptions(catalog, menu, p, i, i === refeed, i === person.feast, person.second?.[i])
    if ('failure' in daily) return fail(daily.failure, i)
    options.push(daily.bands)
  }
  const budget = p.energy.budget
  for (const band of [0, 1]) {
    // A capped day contributes its best reachable total. Keep normal
    // tolerances for the other days without forcing make-up calories.
    const desired = sum(
      options.map((pair, i) =>
        limited(p, i) && pair[band].size ? Math.max(...pair[band].keys()) : p.targets[i],
      ),
    )
    const days = combine(
      options.map((pair) => pair[band]),
      desired,
      band === 0 ? weeklyToleranceKcal : Math.floor(budget / 40),
    )
    if (days) {
      const totals = days.map((d) => d.kcal),
        weekly_kcal = sum(totals)
      const warnings = [...p.warnings, ...review(id, p.energy, p.dates, person.fast, totals, 'resolved')]
      if (
        p.targets.some((_, i) => limited(p, i)) &&
        budget - weekly_kcal > weeklyToleranceKcal &&
        p.energy.goal_mode !== 'loss_rate' &&
        !(p.energy.goal_mode === 'manual_average' && person.lower_weight_target)
      ) {
        warnings.push({
          code: 'LIMIT_SHORTFALL',
          member: id,
          stage: 'resolved',
          dates: p.dates,
          value: weekly_kcal,
          threshold: budget,
          unit: 'kcal/week',
        })
      }
      return {
        ...p,
        status: band === 0 ? 'optimal' : 'approximate',
        days,
        weekly_kcal,
        delta_kcal: weekly_kcal - budget,
        warnings,
      }
    }
  }
  return fail({ code: 'WEEKLY_DRIFT' }, null)
}

export function solve(catalog: Catalog, week: Week, cancelled?: Cancelled): Household {
  if (week.menu.length !== 7 || !Object.hasOwn(week.members, week.lead))
    throw new InputError('INVALID_HOUSEHOLD')
  const targets = preview(week)
  if (targets.status === 'invalid') throw new InputError(targets.reason.code)
  const plans: Record<string, Plan> = {}
  for (const [id, p] of Object.entries(targets.plans)) {
    const plan = solveMember(catalog, week, id, p, cancelled)
    if (!plan) return { status: 'search_incomplete', plans: {}, groceries: {}, bags: [] }
    plans[id] = plan
  }
  const conflicts = week.menu.flatMap((_, day) => familyConflicts(catalog, week, day))
  if (conflicts.length) return { status: 'infeasible', plans, conflicts, groceries: {}, bags: [] }
  if (Object.values(plans).some((p) => p.status === 'infeasible'))
    return { status: 'infeasible', plans, groceries: {}, bags: [] }
  const status = Object.values(plans).some((p) => p.status === 'approximate') ? 'approximate' : 'optimal'
  return { status, plans, ...supplies(catalog, week, plans) }
}
