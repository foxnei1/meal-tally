// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { calendar } from '../app/calendar'
import { recordFor, sample } from '../data/planRecord'
import { snapshot } from '../data/history'
import type { Cloud } from '../features/sync/mode'
import { download } from '../features/backups/BackupView'
import { Reminders } from './Reminders'
import {
  clearReminders,
  enableNotifications,
  listenForTaps,
  reconcileNotifications,
} from './notifications'
import { callback, openLink, returned } from './links'
import { defaults, type Alert } from './schedule'

const plugin = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
  getPending: vi.fn(),
  removeAllDeliveredNotifications: vi.fn(),
  createChannel: vi.fn(),
  addListener: vi.fn(),
  choose: vi.fn(),
  save: vi.fn(),
}))
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android' },
  registerPlugin: () => plugin,
}))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }))
vi.mock('@capacitor/app', () => ({ App: plugin }))
const now = Date.parse('2026-06-14T11:00:00Z')
const plan = recordFor({ ...sample, configured: true }, 2)
const dates = calendar('2026-06-14', plan.settings)
const weeks = [snapshot(plan, dates.weeks[0], 2)]
const props = { plan, dates, visible: true, scope: 'house/a', member: 'A', open: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
  plugin.checkPermissions.mockResolvedValue({ display: 'granted' })
  plugin.getPending.mockResolvedValue({ notifications: [] })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps the planner usable after denial and asks only when enabling', async () => {
  plugin.checkPermissions.mockResolvedValue({ display: 'prompt' })
  plugin.requestPermissions.mockResolvedValue({ display: 'denied' })
  render(<Reminders {...props} />)
  expect(plugin.requestPermissions).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Groceries' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Android settings')
  expect(plugin.requestPermissions).toHaveBeenCalledTimes(1)
  expect(plugin.schedule).not.toHaveBeenCalled()
  expect(localStorage.getItem('meal-tally.reminders.house/a')).toBeNull()
  expect(screen.getByRole('button', { name: 'Refresh reminders' })).toBeTruthy()
  plugin.checkPermissions.mockResolvedValue({ display: 'granted' })
  expect(await enableNotifications()).toBe(true)
  expect(plugin.requestPermissions).toHaveBeenCalledTimes(1)
})

it('schedules published times only, opens the list on tap, cancels stale alerts and isolates members', async () => {
  const history = vi.fn().mockResolvedValue(weeks)
  const cloud: Cloud = { plan, history, save: vi.fn(), editing: vi.fn() }
  const { rerender } = render(<Reminders {...props} cloud={cloud} />)
  listenForTaps()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Groceries' }))
  await waitFor(() => expect(plugin.schedule).toHaveBeenCalledTimes(1))
  const notifications = plugin.schedule.mock.calls[0][0].notifications
  expect(notifications).toHaveLength(1)
  expect(notifications[0]).toMatchObject({
    channelId: 'grocery_reminders',
    title: 'Meal Tally',
    isExactNotification: false,
  })
  expect(JSON.stringify(notifications)).not.toContain('house/a')
  expect(plugin.createChannel).toHaveBeenCalledTimes(6)
  plugin.getPending.mockResolvedValue({ notifications })
  act(() => plugin.addListener.mock.calls[0][1]({ actionId: 'tap', notification: notifications[0] }))
  expect(props.open).toHaveBeenCalledWith('Groceries')
  rerender(<Reminders {...props} cloud={{ ...cloud, stale: true }} />)
  await waitFor(() =>
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: notifications[0].id }] }),
  )
  rerender(<Reminders {...props} key="b" member="B" scope="house/b" cloud={cloud} />)
  expect((screen.getByRole('checkbox', { name: 'Groceries' }) as HTMLInputElement).checked).toBe(false)
  expect(plugin.schedule).toHaveBeenCalledTimes(1)
})

it('discards a slow history read when the selected adult changes', async () => {
  let reply!: (saved: typeof weeks) => void
  const history = vi.fn(
    () =>
      new Promise<typeof weeks>((resolve) => {
        reply = resolve
      }),
  )
  const cloud: Cloud = { plan, history, save: vi.fn(), editing: vi.fn() }
  localStorage.setItem(
    'meal-tally.reminders.house/a',
    JSON.stringify({ ...defaults, enabled: ['daily_plan'] }),
  )
  const { rerender } = render(<Reminders {...props} cloud={cloud} />)
  await waitFor(() => expect(history).toHaveBeenCalled())
  rerender(<Reminders {...props} key="b" member="B" scope="house/b" cloud={cloud} />)
  await act(async () => reply(weeks))
  expect(plugin.schedule).not.toHaveBeenCalled()
})

it('keeps unchanged IDs and cancels obsolete times, including after permission loss and sign-out', async () => {
  const alert: Alert = { id: 12, at: now + 100000, channelId: 'daily_plan', event: 'preview' }
  plugin.getPending.mockResolvedValue({
    notifications: [{ id: 12, extra: { at: alert.at, category: 'daily_plan' } }, { id: 14 }],
  })
  await reconcileNotifications([alert])
  expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 14 }] })
  expect(plugin.schedule).not.toHaveBeenCalled()
  await reconcileNotifications([{ ...alert, at: alert.at + 1000 }])
  expect(plugin.schedule).toHaveBeenCalledTimes(1)
  plugin.checkPermissions.mockResolvedValue({ display: 'denied' })
  expect(await reconcileNotifications([alert])).toBe('denied')
  clearReminders()
  await reconcileNotifications([])
  expect(plugin.removeAllDeliveredNotifications).toHaveBeenCalled()
  expect(plugin.schedule).toHaveBeenCalledTimes(1)
})

it('treats a cancelled Android file choice separately from a completed export', async () => {
  plugin.choose.mockResolvedValueOnce({ selected: false }).mockResolvedValueOnce({ selected: true })
  expect(await download('{}', 'meal-tally-test.json')).toBe(false)
  expect(plugin.save).not.toHaveBeenCalled()
  expect(await download('{}', 'meal-tally-test.json')).toBe(true)
  expect(plugin.save).toHaveBeenCalledWith({ text: '{}' })
})

it('accepts only the fixed HTTPS callback routes and rechecks the session on return', async () => {
  const host = 'https://meal-tally.turntally-family.workers.dev'
  const path = '/api/auth/callback?code=example'
  expect(callback(host + path, host)).toBe(path)
  expect(callback(host + '/api/kroger/cart/callback?code=test&state=test', host)).toContain(
    'cart/callback',
  )
  expect(callback(host + '/join?ignored=yes', host)).toBe('/join')
  for (const url of [
    host + '/api/auth/delete',
    host + '.example' + path,
    host + path + '#token',
    host + path + '&code=another',
    host.replace('https', 'http') + path,
    'bad',
  ])
    expect(callback(url, host)).toBeUndefined()
  const send = vi.fn().mockResolvedValue({})
  vi.stubGlobal('fetch', send)
  const back = vi.fn()
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      location: { origin: host },
      history: { replaceState: vi.fn() },
    }),
  )
  window.addEventListener(returned, back, { once: true })
  await openLink(host + path)
  expect(send).toHaveBeenCalledWith(
    path,
    expect.objectContaining({ redirect: 'manual', credentials: 'same-origin' }),
  )
  expect(back).toHaveBeenCalledTimes(1)
})
