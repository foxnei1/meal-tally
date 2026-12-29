// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { App } from '../app/App'
import { storageKey } from '../data/localStorageRepository'
import { calendar } from '../app/calendar'
import { recordFor, sample } from '../data/planRecord'
import { snapshot } from '../data/history'
import type { Cloud } from '../features/sync/mode'
import { download } from '../features/backups/BackupView'
import { Reminders } from './Reminders'
import {
  clearReminders,
  enableNotifications,
  lastSchedule,
  listenForTaps,
  reminderMember,
  reminderScope,
  reconcileNotifications,
} from './notifications'
import { callback, openLink, returned } from './links'
import { defaults, type Alert } from './schedule'

const plugin = vi.hoisted(() => ({
  print: vi.fn(),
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

it('routes a cold weigh-in to B, guards unfinished edits and refreshes Today overnight', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const scope = reminderScope(undefined, undefined, 'B')
  const key = 'meal-tally.reminders.' + scope
  localStorage.setItem(storageKey, JSON.stringify({ ...plan, history: weeks }))
  localStorage.setItem(key, JSON.stringify({ ...defaults, enabled: ['weigh_in', 'daily_plan'] }))
  render(<Reminders {...props} plan={{ ...plan, history: weeks }} scope={scope} member="B" />)
  await waitFor(() => expect(plugin.schedule).toHaveBeenCalledOnce())
  expect(reminderMember(undefined, undefined, ['A', 'B'])).toBe('B')
  expect(reminderMember('other', 'other', ['A', 'B'])).toBeUndefined()
  expect(reminderMember(undefined, undefined, ['A'])).toBeUndefined()
  const notifications = plugin.schedule.mock.calls[0][0].notifications
  const weigh = notifications.find((n: {channelId: string}) => n.channelId === 'weigh_in')
  const tomorrow = notifications.find((n: {extra: {at: number}}) => n.extra.at === Date.parse('2026-06-16T15:30:00Z'))
  expect(weigh).toBeTruthy()
  expect(tomorrow).toBeTruthy()
  cleanup()
  listenForTaps()
  const tap = (notification: unknown) => plugin.addListener.mock.calls[0][1]({ actionId: 'tap', notification })
  tap(weigh)
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Progress' })).toBeTruthy()
  expect((screen.getByLabelText('Active adult') as HTMLSelectElement).value).toBe('B')
  const weight = screen.getByLabelText(/Morning weight/) as HTMLInputElement
  fireEvent.change(weight, { target: { value: '185' } })
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
  vi.stubGlobal('confirm', confirm)
  vi.setSystemTime(tomorrow.extra.at)
  act(() => tap(weigh))
  act(() => tap({ ...tomorrow, id: 999 }))
  expect(confirm).not.toHaveBeenCalled()
  act(() => tap(tomorrow))
  expect(confirm).toHaveBeenCalledOnce()
  expect(weight.value).toBe('185')
  act(() => tap(tomorrow))
  expect(screen.getByRole('button', {name: 'Tuesday, June 16'}).getAttribute('aria-pressed')).toBe('true')
})

it('keeps a historical edit on cancel and logs today on accepting a weigh-in reminder', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
  localStorage.setItem(storageKey, JSON.stringify({ ...plan, history: weeks }))
  const key = 'meal-tally.reminders.' + reminderScope(undefined, undefined, 'A')
  localStorage.setItem(key, JSON.stringify({ ...defaults, enabled: ['weigh_in'] }))
  listenForTaps()
  render(<App />)
  await waitFor(() => expect(plugin.schedule).toHaveBeenCalledOnce())
  const notification = plugin.schedule.mock.calls[0][0].notifications[0]
  const tap = () => act(() => plugin.addListener.mock.calls[0][1]({ actionId: 'tap', notification }))
  const date = () => screen.getByLabelText('Date') as HTMLInputElement
  const weight = () => screen.getByLabelText(/Morning weight/) as HTMLInputElement
  vi.setSystemTime(notification.extra.at)
  fireEvent.click(screen.getByRole('button', { name: 'Weigh-in' }))
  fireEvent.change(date(), { target: { value: '2026-06-13' } })
  fireEvent.change(weight(), { target: { value: '183' } })
  tap()
  expect(date().value).toBe('2026-06-13')
  expect(weight().value).toBe('183')
  tap()
  expect(date().value).toBe('2026-06-14')
  expect(weight().value).toBe('')
  fireEvent.change(weight(), { target: { value: '185' } })
  tap()
  expect(weight().value).toBe('185')
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  const journal = JSON.parse(localStorage.getItem(storageKey)!).journals.A
  expect(journal['2026-06-14'].weightLb).toBe(185)
  expect(journal['2026-06-13']).toBeUndefined()
})

it('preserves B through a newer cloud plan, interrupted refresh and restart, then clears on revocation', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const account = '22222222-2222-4222-8222-222222222222'
  const house = '33333333-3333-4333-8333-333333333333'
  const key = 'meal-tally.reminders.' + reminderScope(account, house, 'B')
  const prefs = JSON.stringify({ ...defaults, enabled: ['daily_plan'] })
  localStorage.setItem(key, prefs)
  localStorage.setItem(lastSchedule, key + '/2/' + prefs)
  const selected = () => reminderMember(account, house, ['A', 'B'])
  const member = () => (screen.getByLabelText('Active adult') as HTMLSelectElement).value
  const mount = () => render(
    <App account={account} access={{ status: 'member', role: 'owner', profile: 'A', house, hasPlan: true }} />,
  )
  let version = 2
  let interrupted = false
  let revoked = false
  const history = vi.fn(() =>
    interrupted ? Response.json({}, { status: 503 }) : Response.json({ status: 'history', weeks }),
  )
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const command = JSON.parse(String(init.body))
    if (revoked) return Response.json({}, { status: 403 })
    if (command.action === 'history') return history()
    if (command.action === 'watch' || command.known?.version === version)
      return Response.json({ status: 'current' })
    return Response.json({
      status: 'loaded', house, version, savedAt: '2026-06-14T11:00:00Z', plan: { ...plan, revision: version },
    })
  })
  mount()
  await waitFor(() => expect(plugin.schedule).toHaveBeenCalledOnce())
  expect(member()).toBe('B')
  const { notifications } = plugin.schedule.mock.calls[0][0]
  plugin.getPending.mockResolvedValue({ notifications })
  fireEvent.click(screen.getByRole('button', { name: 'Weigh-in' }))
  version++
  fireEvent(window, new Event('focus'))
  await screen.findByText('Newer plan available')
  await waitFor(() => expect(localStorage.getItem(lastSchedule)).toBeNull())
  expect(plugin.cancel).toHaveBeenCalled()
  expect(selected()).toBe('B')
  expect(reminderMember('other', house, ['A', 'B'])).toBeUndefined()
  expect(reminderMember(account, 'other', ['A', 'B'])).toBeUndefined()
  expect(reminderMember(account, house, ['A'])).toBeUndefined()
  plugin.getPending.mockResolvedValue({ notifications: [] })
  fireEvent.click(screen.getByRole('button', { name: 'Review' }))
  fireEvent.click(screen.getByRole('button', { name: 'Load latest plan' }))
  await waitFor(() => expect(plugin.schedule).toHaveBeenCalledTimes(2))
  expect(member()).toBe('B')
  expect(plugin.schedule.mock.calls[1][0].notifications).toEqual(notifications)
  interrupted = true
  version++
  fireEvent(window, new Event('focus'))
  await waitFor(() => expect(localStorage.getItem(lastSchedule)).toBeNull())
  await waitFor(() => expect(history.mock.results.at(-1)?.value.status).toBe(503))
  cleanup()
  interrupted = false
  mount()
  await waitFor(() => expect(plugin.schedule).toHaveBeenCalledTimes(3))
  expect(member()).toBe('B')
  revoked = true
  fireEvent(window, new Event('focus'))
  await screen.findByText('Cloud plan unavailable')
  expect(selected()).toBeUndefined()
})

it('recovers from a transient history failure and stops retrying after unmount', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(now)
  const history = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(weeks)
  localStorage.setItem('meal-tally.reminders.house/a', JSON.stringify({ ...defaults, enabled: ['daily_plan'] }))
  const cloud: Cloud = { plan, history, save: vi.fn(), editing: vi.fn() }
  const { unmount } = render(<Reminders {...props} cloud={cloud} />)
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(history).toHaveBeenCalledOnce()
  expect(plugin.schedule).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(5000))
  expect(history).toHaveBeenCalledTimes(2)
  expect(plugin.schedule).toHaveBeenCalledOnce()
  history.mockRejectedValue(new Error())
  fireEvent.click(screen.getByRole('button', { name: 'Refresh reminders' }))
  await act(() => vi.advanceTimersByTimeAsync(100))
  unmount()
  await act(() => vi.advanceTimersByTimeAsync(60000))
  expect(history).toHaveBeenCalledTimes(3)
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

it('uses the Android print sheet and lets a cook retry cancelled and failed recipe exports', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  render(<App today="2026-06-16" />)
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('Recipes')
  click('Open Spanish potato tortilla')
  plugin.print.mockRejectedValueOnce(new Error())
  click('Print recipe')
  expect(await screen.findByText(/Couldn’t open print preview/)).toBeTruthy()
  click('Print recipe')
  expect(plugin.print).toHaveBeenCalledTimes(2)
  plugin.choose.mockResolvedValueOnce({ selected: false }).mockResolvedValue({ selected: true })
  plugin.save.mockRejectedValueOnce(new Error()).mockResolvedValue(undefined)
  click('Download recipe')
  expect(await screen.findByText(/Recipe download cancelled/)).toBeTruthy()
  expect(plugin.save).not.toHaveBeenCalled()
  click('Download recipe')
  expect(await screen.findByText(/Couldn’t save the recipe/)).toBeTruthy()
  click('Download recipe')
  expect(await screen.findByText(/Recipe export started/)).toBeTruthy()
  expect(plugin.save).toHaveBeenCalledTimes(2)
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
  const path = '/api/auth/android?code=example'
  expect(callback(host + path, host)).toBe(path)
  expect(callback(host + '/api/auth/android#error=access_denied&error_code=otp_expired', host))
    .toBe('/api/auth/android?error=expired')
  expect(callback(host + '/api/kroger/cart/android?code=test&state=test', host)).toContain(
    'cart/android',
  )
  expect(callback(host + '/join?ignored=yes', host)).toBe('/join')
  for (const url of [
    host + '/api/auth/delete',
    host + '/api/auth/callback?code=web',
    host + '/api/kroger/cart/callback?code=web&state=test',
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
