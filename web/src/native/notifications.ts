import { Capacitor } from '@capacitor/core'
import { LocalNotifications as plugin } from '@capacitor/local-notifications'
import { categories, channels, type Alert } from './schedule'

export const android = Capacitor.getPlatform() === 'android'
export type Destination = (typeof channels)[keyof typeof channels][2]

let destination: Destination | undefined
let onTap: (() => void) | undefined
export function listenForTaps() {
  if (!android) return
  void plugin.addListener('localNotificationActionPerformed', ({ notification, actionId }) => {
    if (actionId !== 'tap') return
    const category = categories.find((id) => id === notification.extra?.category)
    if (!category) return
    destination = channels[category][2]
    onTap?.()
  })
}

export function routeTaps(open: (page: Destination) => void) {
  function take() {
    if (!destination) return
    const page = destination
    destination = undefined
    open(page)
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
  void reconcileNotifications([], true).catch(() => {
    // A notification failure may never block sign-out or revocation.
  })
}
