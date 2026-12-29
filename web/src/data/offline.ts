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
const pendingKey = offlineKey + '.removal'
let blocked: string | undefined

function removalPending() {
  try {
    return blocked ?? sessionStorage.getItem(pendingKey)
  } catch {
    return blocked
  }
}

function clearBlock() {
  blocked = undefined
  try {
    if (removalPending()) sessionStorage.removeItem(pendingKey)
  } catch {
    // The old offline copy is already gone.
  }
}

function copyOwner(raw: string | null) {
  if (!raw) return
  try {
    const owner = JSON.parse(raw)?.account
    if (typeof owner === 'string') return owner
  } catch {
    // Discard unreadable copies too.
  }
}

export function retryOfflineRemoval() {
  const pending = removalPending()
  return !pending || forgetCopy(pending === '*' ? undefined : pending)
}

export function forgetCopy(account?: string) {
  let raw: string | null | undefined
  let owner: string | undefined
  try {
    raw = localStorage.getItem(offlineKey)
    owner = copyOwner(raw)
    // A late confirmation or retry must not erase a different user's new copy.
    if (account && owner && owner !== account) {
      if (removalPending() === account) clearBlock()
      return true
    }
    if (raw !== null) {
      localStorage.removeItem(offlineKey)
      if (localStorage.getItem(offlineKey) !== null) throw new Error()
    }
    clearBlock()
    return true
  } catch {
    // Suppress reads immediately, including across reloads if either store
    // still permits writes. Always offer a retry until removal is confirmed.
    blocked = owner ?? account ?? '*'
    try {
      if (raw && localStorage.getItem(offlineKey) === raw) localStorage.setItem(offlineKey, '')
    } catch {
      // Local storage may be read-only.
    }
    try {
      sessionStorage.setItem(pendingKey, blocked)
    } catch {
      // Both stores may be disabled. Preserve the in-memory block.
    }
    return false
  }
}
export function readCopy() {
  if (removalPending()) return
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
  if (!retryOfflineRemoval()) return false
  const copy = readCopy()
  if (copy && (copy.account !== account || copy.expires !== expires)) return forgetCopy()
  return !removalPending()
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
  if (removalPending() && (!enable || !retryOfflineRemoval())) return false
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
