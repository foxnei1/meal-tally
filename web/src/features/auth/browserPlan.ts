import { storageKey } from '../../data/localStorageRepository'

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
  try {
    localStorage.removeItem(storageKey + '.' + account)
    localStorage.removeItem('meal-tally.sync.' + account)
    forgetDeletion(account)
    return true
  } catch {
    return false
  }
}
