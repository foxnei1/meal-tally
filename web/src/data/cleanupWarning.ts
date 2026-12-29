export function cleanupWarning(android: boolean, offlineOnly: boolean) {
  const copy = offlineOnly ? 'offline copy' : android ? 'app copy' : 'browser copy'
  const clear = android
    ? 'clear Meal Tally’s app storage in Android Settings'
    : 'clear this site’s data in your browser settings'
  return `Couldn’t remove the ${copy}. An old copy may reappear if you restart offline. Retry now. If that fails, ${clear} before restarting or sharing this device. Clearing storage removes all local plans and unsaved edits.`
}
