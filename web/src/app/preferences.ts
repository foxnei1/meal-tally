import { rootOf, latest, type Library } from '../domain/catalog/library'
import { recipe } from './sample'
import { choices, diners, menuAt, recipeIds, type Selection } from './swaps'
import type { PlannedWeek } from './calendar'

type Meal = { key: string; people: string[]; day: number }
export type MenuMeal = Meal & { source: string; slot: number }
export type History = Map<string, Meal[]>
export const dayNumber = (iso: string) => Date.parse(iso) / 86400000

// Each serving opportunity counts once. Two servings at a sitting and
// multiple people at a shared table do not inflate the repeat penalty.
export function remember(history: History, meal: Meal) {
  if (!meal.people.length) return
  const key = rootOf(meal.key)
  const meals = history.get(key) ?? []
  meals.push(meal)
  history.set(key, meals)
}
export function mealsOn(data: PlannedWeek, day: number): MenuMeal[] {
  const meals: MenuMeal[] = []
  for (const [id, plan] of Object.entries(data.plans)) {
    if (plan.breakfast?.day === day)
      meals.push({ key: plan.breakfast.meal.recipe, slot: 3, source: id, people: [id], day })
  }
  for (const slot of [0, 1, 2]) {
    for (const source of choices(data.week, slot)) {
      const selection = { day, slot, source, index: 0 }
      const people = diners(data, selection)
      if (people.length) meals.push({ day, slot, source, key: menuAt(data.week, selection), people })
    }
  }
  return meals
}

export function preference(library: Library | undefined, key: string, people: string[]) {
  const all = library?.ratings[rootOf(key)] ?? {}
  const votes = people.flatMap((id) => (all[id] ? [{ id, stars: all[id] }] : []))
  const count = votes.length
  const total = votes.reduce((sum, v) => sum + v.stars, 0)
  const average = count ? total / count : null
  const low = votes.filter((v) => v.stars <= 2).length
  const mixed = low > 0 && votes.some((v) => v.stars >= 4)
  // Three stars and missing votes are neutral. One low vote has slightly
  // more influence than an opposing high vote, without becoming a veto.
  const score = count ? (6 * (total - 3 * count) - 4 * low) / count : 0
  return { votes, count, average, mixed, low, score }
}

export function match(library: Library | undefined, meal: Meal, history: History, useRatings = true) {
  const { key, people, day } = meal
  const opinion = preference(useRatings ? library : undefined, key, people)
  const repeats = (history.get(rootOf(key)) ?? []).filter((m) => m.people.some((id) => people.includes(id)))
  const recent = repeats.filter((m) => Math.abs(m.day - day) < 7)
  const adjacent = recent.some((m) => Math.abs(m.day - day) <= 1)
  const discovery = !!library?.editions[key] && people.length > 0 && !repeats.length && !opinion.count
  // A recent repeat costs more than the largest possible five-star boost.
  const score =
    opinion.score +
    (discovery ? 4 : 0) -
    recent.length * 20 -
    (adjacent ? 36 : 0) -
    (repeats.length - recent.length) * 3
  return { ...opinion, score, discovery, adjacent, repeats: recent.length }
}
export type Match = ReturnType<typeof match>

export function swapRanking(data: PlannedWeek, selection: Selection, library?: Library, useRatings = true) {
  const people = diners(data, selection)
  const history: History = new Map()
  for (let day = 0; day < 7; day++) {
    for (const m of mealsOn(data, day)) {
      if (day !== selection.day || m.source !== selection.source || m.slot !== selection.slot)
        remember(history, m)
    }
  }
  const current = menuAt(data.week, selection)
  const candidates = [...latest(data.week.editions).values(), ...recipeIds].filter(
    (key) => key !== current && recipe(key, data.week.editions).slot === selection.slot,
  )
  return candidates
    .map((key) => ({
      key,
      match: match(library, { key, day: selection.day, people }, history, useRatings),
    }))
    .sort((a, b) => b.match.score - a.match.score)
}

export function swapStatus(after: PlannedWeek, before?: PlannedWeek) {
  if (after.status === 'infeasible' || after.status === 'search_incomplete') return 'No fit'
  if (after.status === 'approximate') return 'Review'
  // A standing warning (for example a capped maintenance week) shouldn't
  // hide every option. Both save flows still require acknowledgement.
  const warnings = Object.values(after.plans).flatMap((p) => p.warnings)
  if (warnings.length) {
    const existing = warnings.every((w) =>
      before?.plans[w.member]?.warnings.some((old) => old.code === w.code),
    )
    return existing ? 'Check warnings' : 'Review'
  }
  if (Object.values(after.plans).some((p) => p.limits && p.status !== 'infeasible' && p.delta_kcal < 0))
    return 'Within meal limits'
  return 'Fits targets'
}
export type SwapStatus = ReturnType<typeof swapStatus> | 'Excluded'
export function compatible(status?: SwapStatus) {
  return status === 'Fits targets' || status === 'Within meal limits'
}

export function canSuggest(status?: SwapStatus) {
  return compatible(status) || status === 'Check warnings'
}

export function isFavorite(m: Match) {
  return m.average !== null && m.average >= 4 && !m.low
}

export function mealReason(m: Match, ratings: boolean) {
  if (m.mixed) return 'Mixed ratings'
  if (m.low) return 'Low rating'
  if (isFavorite(m)) return 'Diner favorite'
  if (m.discovery) return 'Household recipe to try'
  if (m.repeats) return 'Repeat this week'
  if (!m.count && ratings) return 'Unrated by these diners'
  return 'First time this week'
}

export function matchLabel(m: Match, ratings = true) {
  const rating = m.mixed
    ? 'Mixed ratings'
    : m.average !== null
      ? m.average.toFixed(1) + ' ★ from ' + m.count + (m.count === 1 ? ' diner' : ' diners')
      : m.discovery
        ? 'Household recipe to try'
        : ratings
          ? 'Unrated by these diners'
          : ''
  const variety = m.repeats ? 'Also planned this week' : m.discovery ? '' : 'New to this week'
  return [rating, variety].filter(Boolean).join(' · ')
}
