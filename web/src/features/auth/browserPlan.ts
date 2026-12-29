import { storageKey } from '../../data/localStorageRepository'
import { forgetCopy } from '../../data/offline'

// Remember the account only in the tab where DELETE was submitted. A sign-out
// alone is ambiguous and must never cause a browser-only plan to disappear.
const pendingKey = 'meal-tally.deleting'

export function pendingDeletion() {
  try {
    return sessionStorage.getItem(pendingKey) ?? undefined
  } catch {
    return undefined
  }
}

export function rememberDeletion(account: string) {
  try {
    sessionStorage.setItem(pendingKey, account)
  } catch {
    // Confirmed deletion still clears the plan without session storage.
  }
}

export function forgetDeletion(account: string) {
  try {
    if (pendingDeletion() === account) sessionStorage.removeItem(pendingKey)
  } catch {
    // Session storage can be disabled.
  }
}

export function removeBrowserPlan(account: string) {
  const removedOffline = forgetCopy(account)
  try {
    localStorage.removeItem(storageKey + '.' + account)
    localStorage.removeItem('meal-tally.sync.' + account)
    const prefix = 'meal-tally.reminders.[' + JSON.stringify(account) + ','
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix)) localStorage.removeItem(key)
    }
    if (!removedOffline) return false
    forgetDeletion(account)
    return true
  } catch {
    return false
  }
}
