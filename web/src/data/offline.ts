import * as v from 'valibot'
import type { Published } from './cloudRepository'
import { historySchema, snapshot } from './history'
import { calendar, householdToday } from '../app/calendar'

export const offlineKey = 'meal-tally.confirmed.week-view'
const view = v.strictObject({
  account: v.pipe(v.string(), v.uuid()),
  house: v.pipe(v.string(), v.uuid()),
  expires: v.number(),
  version: v.number(),
  savedAt: v.string(),
  weeks: historySchema,
  member: v.string(),
})
export type Copy = v.InferOutput<typeof view>
export function forgetCopy() {
  try {
    localStorage.removeItem(offlineKey)
  } catch {
    /* Restricted storage. */
  }
}
export function readCopy() {
  try {
    const raw = localStorage.getItem(offlineKey)
    if (!raw) return
    const copy = v.parse(view, JSON.parse(raw))
    if (copy.expires > Date.now() && copy.weeks.length === 3 && Number.isFinite(Date.parse(copy.savedAt)))
      return copy
  } catch {
    /* Never render a partial or unreadable copy. */
  }
  forgetCopy()
}
export function checkAccount(account?: string, expires?: number) {
  const copy = readCopy()
  if (copy && (copy.account !== account || copy.expires !== expires)) forgetCopy()
}
export function frozenWeeks(active: Published) {
  const { plan } = active
  const dates = calendar(householdToday(plan.settings.home.zone), plan.settings)
  return dates.weeks.map((w) => snapshot(plan, w, plan.revision, active.savedAt!))
}
export function cacheCopy(
  active: Published,
  account: string,
  expires: number,
  member: string,
  enable = false,
) {
  const prior = readCopy()
  if (
    !enable &&
    (!prior || prior.account !== account || prior.house !== active.house || prior.expires !== expires)
  )
    return false
  if (expires <= Date.now() || !active.savedAt) return false
  if (
    prior &&
    prior.account === account &&
    prior.house === active.house &&
    prior.expires === expires &&
    prior.version > active.version
  )
    return true
  const next = v.parse(view, {
    account,
    expires,
    house: active.house,
    version: active.version,
    savedAt: active.savedAt,
    weeks: frozenWeeks(active),
    member,
  })
  localStorage.setItem(offlineKey, JSON.stringify(next))
  return true
}
