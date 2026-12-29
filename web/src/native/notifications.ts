import { Capacitor } from '@capacitor/core'
import { LocalNotifications as plugin } from '@capacitor/local-notifications'
import { categories, channels, type Alert } from './schedule'

export const android = Capacitor.getPlatform() === 'android'
export type Destination = (typeof channels)[keyof typeof channels][2]

export type Tap = { category: keyof typeof channels; id: number; at: number }
export const lastSchedule = 'meal-tally.reminders.last'
const selectedScope = 'meal-tally.reminders.selected'
export const reminderScope = (account: string | undefined, house: string | undefined, member: string) =>
  JSON.stringify([account, house, member])

// The selected profile survives a stale revision or failed history read even
// while all unsafe alerts and the successful schedule marker are cleared.
export function rememberReminderMember(scope?: string) {
  if (!android) return
  try {
    if (scope) localStorage.setItem(selectedScope, scope)
    else {
      localStorage.removeItem(selectedScope)
      localStorage.removeItem(lastSchedule)
    }
  } catch {
    // Restricted storage must not prevent cancellation or sign-out.
  }
}

export function reminderMember(account: string | undefined, house: string | undefined, profiles: string[]) {
  if (!android) return
  try {
    const scope = localStorage.getItem(selectedScope)
    if (scope) return profiles.find((member) => scope === reminderScope(account, house, member))
    // Version 0.5.0 stored the active profile only in the schedule marker.
    const token = localStorage.getItem(lastSchedule)
    return profiles.find((member) =>
      token?.startsWith('meal-tally.reminders.' + reminderScope(account, house, member) + '/'),
    )
  } catch {
    return undefined
  }
}

let destination: Tap | undefined
let onTap: (() => void) | undefined
export function listenForTaps() {
  if (!android) return
  void plugin.addListener('localNotificationActionPerformed', ({ notification, actionId }) => {
    if (actionId !== 'tap') return
    const category = categories.find((id) => id === notification.extra?.category)
    if (!category) return
    destination = { category, at: notification.extra.at, id: notification.id }
    onTap?.()
  })
}

export function routeTaps(open: (tap: Tap) => void) {
  function take() {
    if (!destination) return
    const tap = destination
    destination = undefined
    open(tap)
  }
  onTap = take
  take()
  return () => {
    if (onTap === take) onTap = undefined
  }
}

export async function enableNotifications() {
  if (!android) return true
  const state = await plugin.checkPermissions()
  return state.display === 'granted' || (await plugin.requestPermissions()).display === 'granted'
}

export type Refresh = 'ready' | 'denied' | 'preview'
// Serialise writes. A slow schedule must finish before logout or a switch
// cancels its alarms. Never reschedule a timestamp that has already passed.
let work: Promise<unknown> = Promise.resolve()
export function reconcileNotifications(alerts: Alert[], clearDelivered = false): Promise<Refresh> {
  if (!android) return Promise.resolve('preview')
  async function update(): Promise<Refresh> {
    const allowed = !alerts.length || (await plugin.checkPermissions()).display === 'granted'
    const desired = new Map((allowed ? alerts : []).map((a) => [a.id, a]))
    const { notifications } = await plugin.getPending()
    const remove = notifications.filter((n) => {
      const next = desired.get(n.id)
      if (!next || n.extra?.at !== next.at || n.extra?.category !== next.channelId) return true
      desired.delete(n.id)
      return false
    })
    if (remove.length) await plugin.cancel({ notifications: remove.map(({ id }) => ({ id })) })
    if (clearDelivered) await plugin.removeAllDeliveredNotifications()
    if (!allowed) return 'denied'
    if (!desired.size) return 'ready'
    for (const id of categories)
      await plugin.createChannel({ id, name: channels[id][0], importance: 3, visibility: -1 })
    const add = [...desired.values()]
      .filter((a) => a.at > Date.now())
      .map((a) => ({
        id: a.id,
        channelId: a.channelId,
        title: 'Meal Tally',
        body: channels[a.channelId][1],
        smallIcon: 'ic_notification',
        isExactNotification: false,
        schedule: { at: new Date(a.at), allowWhileIdle: true },
        extra: { at: a.at, category: a.channelId },
      }))
    if (add.length) await plugin.schedule({ notifications: add })
    return 'ready'
  }
  const result = work.then(update, update)
  work = result
  return result
}

export function clearReminders() {
  destination = undefined
  rememberReminderMember()
  void reconcileNotifications([], true).catch(() => {
    // A notification failure may never block sign-out or revocation.
  })
}
