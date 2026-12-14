import { checked, recordFor, sample, type LocalPlan } from './planRecord'

export type { LocalPlan } from './planRecord'
export { sample } from './planRecord'
export const storageKey = 'meal-tally.household'
const keyFor = (account?: string) => (account ? storageKey + '.' + account : storageKey)

export class UnreadablePlan extends Error {
  constructor(readonly original: string) {
    super(
      'The saved household has an unknown format or invalid values. The original data is still in this browser.',
    )
  }
}

export function loadPlan(account?: string): LocalPlan {
  const text = window.localStorage.getItem(keyFor(account))
  if (text === null) return sample
  try {
    return checked(JSON.parse(text))
  } catch {
    throw new UnreadablePlan(text)
  }
}

const conflict = 'Another tab changed the household. Reload to see the saved version before editing again.'

export function readCurrent(expected: LocalPlan, account?: string) {
  const current = loadPlan(account)
  if (current.revision !== expected.revision) throw new Error(conflict)
  return current
}

// One write replaces all fields, including any draft. Never advance the in-memory
// revision until the browser has accepted the complete record.
export function replacePlan(expected: LocalPlan | UnreadablePlan, incoming: LocalPlan, account?: string) {
  const prior = expected instanceof UnreadablePlan ? 0 : expected.revision
  const next = recordFor(incoming, Math.max(prior, incoming.revision) + 1)
  const text = JSON.stringify(next)
  if (expected instanceof UnreadablePlan) {
    if (window.localStorage.getItem(keyFor(account)) !== expected.original) throw new Error(conflict)
  } else readCurrent(expected, account)
  window.localStorage.setItem(keyFor(account), text)
  return next
}
export function savePlan(plan: LocalPlan, account?: string): LocalPlan {
  return replacePlan(plan, plan, account)
}

export function storageMessage(e: unknown) {
  if (e instanceof Error && !(e instanceof DOMException) && e.name === 'Error') return e.message
  return 'Browser storage is unavailable or full. Allow site storage or free some space, then try again.'
}
