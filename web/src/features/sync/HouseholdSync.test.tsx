import { cacheCopy, forgetCopy, offlineKey, readCopy } from '../../data/offline'
import { calendar } from '../../app/calendar'
import { webcrypto } from 'node:crypto'
import { exportBackup, previewBackup } from '../../domain/backups/backup'
import { snapshot } from '../../data/history'
import * as backups from '../backups/BackupView'
// @vitest-environment jsdom
import { afterEach, beforeEach, it, vi, expect } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../../app/App'
import { savePlan, loadPlan } from '../../data/localStorageRepository'
import { sample, recordFor } from '../../data/planRecord'
import { setSessionTag } from '../auth/session'
import * as notifications from '../../native/notifications'

const house = '11111111-1111-4111-8111-111111111111'
const account = '22222222-2222-4222-8222-222222222222'
const send = vi.fn<typeof fetch>()
const user = () => userEvent.setup()
const button = (name: string) => screen.getByRole('button', { name })
const load = (version = 1, plan = recordFor(sample, version)) =>
  Response.json({
    status: 'loaded',
    house,
    version,
    plan,
    savedAt: '2026-06-16T21:00:00Z',
  })
const mount = () => render(<App today="2026-06-16" account={account} />)
function cloud() {
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  send.mockResolvedValueOnce(load())
  mount()
  return screen.findByRole('button', { name: 'Sync settings' })
}
beforeEach(() => {
  localStorage.clear()
  setSessionTag('a'.repeat(43))
  send.mockReset()
  // A background watch can fire during a slow interaction. Keep it from
  // consuming the queued response for the next user action.
  vi.stubGlobal('fetch', (url: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body === 'string' && JSON.parse(init.body).action === 'watch')
      return Promise.resolve(Response.json({ status: 'current' }))
    return send(url, init)
  })
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  setSessionTag()
})
it('lets an owner invite to a free profile, disclose sharing and revoke a pending invitation', async () => {
  const u = user()
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  const members = [{ id: account, email: 'owner@example.test', profile: 'A', role: 'owner' }]
  const pending = [{ id: house, email: 'sam@example.test', profile: 'B', expires: '2027-01-01' }]
  send
    .mockResolvedValueOnce(load())
    .mockResolvedValueOnce(Response.json({ members, pending: [] }))
    .mockResolvedValueOnce(Response.json({ members, pending, delivered: true }))
    .mockResolvedValueOnce(Response.json({ members, pending: [] }))
  render(
    <App today="2026-06-16" account={account} access={{ status: 'member', role: 'owner', profile: 'A' }} />,
  )
  await u.click(await screen.findByRole('button', { name: 'Sync settings' }))
  await u.click(button('Household access'))
  await u.click(await screen.findByRole('button', { name: 'Invite an adult' }))
  expect(screen.getByText(/weigh-ins and food logs/)).toBeTruthy()
  await u.type(screen.getByLabelText('Email address'), 'sam@example.test')
  const list = screen.getByLabelText('Their adult profile') as HTMLSelectElement
  expect([...list.options].map((x) => x.value)).toEqual(['', 'B'])
  await u.selectOptions(list, 'B')
  await u.click(button('Send invitation'))
  expect(JSON.parse(String(send.mock.calls[2][1]?.body))).toEqual({
    action: 'invite',
    email: 'sam@example.test',
    profile: 'B',
  })
  await u.click(await screen.findByRole('button', { name: 'Cancel invite' }))
  await u.click(button('Cancel invitation'))
  expect(await screen.findByText('Invitation canceled.')).toBeTruthy()
  expect(screen.queryByText('sam@example.test')).toBeNull()
})
it('opens the linked adult on the shared plan without browser upload or backup replacement', async () => {
  const u = user()
  send.mockResolvedValueOnce(load())
  render(
    <App today="2026-06-16" account={account} access={{ status: 'member', role: 'adult', profile: 'B' }} />,
  )
  await u.click(await screen.findByRole('button', { name: 'Sync settings' }))
  expect(screen.queryByText('Household access')).toBeNull()
  expect(screen.queryByText('Switch to browser copy')).toBeNull()
  await u.click(button('Cancel'))
  await u.click(button('Backups'))
  expect(await screen.findByText(/Only the household owner/)).toBeTruthy()
  expect(screen.queryByLabelText('Backup file')).toBeNull()
})
it('only uploads the reviewed browser plan after confirmation, preserving the original', async () => {
  const p = structuredClone(sample)
  p.settings.home.name = 'Island House'
  p.configured = true
  const saved = savePlan(p, account)
  mount()
  expect(send).not.toHaveBeenCalled()
  const u = user()
  send.mockResolvedValueOnce(load())
  await u.click(button('Sync devices'))
  await u.click(button('Review browser plan'))
  expect((button('Replace cloud plan') as HTMLButtonElement).disabled).toBe(true)
  expect(send).toHaveBeenCalledTimes(1)
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({ action: 'read', known: null })
  await u.click(screen.getByLabelText(/Replace the cloud plan/))
  send.mockResolvedValueOnce(load(2, recordFor(saved, 2)))
  await u.click(button('Replace cloud plan'))
  expect(button('Sync settings')).toBeTruthy()
  expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toMatchObject({
    house,
    version: 1,
    action: 'save',
    plan: { settings: { home: { name: 'Island House' } } },
  })
  expect(new Headers(send.mock.calls[1][1]?.headers).get('X-Meal-Session')).toBe('a'.repeat(43))
  expect(loadPlan(account)).toEqual(saved)
})
it('retains an unsuccessful schedule change and does not overwrite a newer version', async () => {
  await cloud()
  const u = user()
  await u.click(button('Schedule'))
  await u.selectOptions(screen.getByLabelText('Daily eating window'), '10:30')
  send.mockResolvedValueOnce(Response.json({}, { status: 409 }))
  await u.click(button('Use schedule'))
  expect(screen.getByRole('alert').textContent).toMatch(/Another device/)
  expect(button('Download my draft')).toBeTruthy()
  expect(
    JSON.parse(String(send.mock.calls[1][1]?.body)).plan.settings.exceptions['2026-06-14'],
  ).toBeTruthy()
  await u.click(button('Keep editing'))
  expect((screen.getByLabelText('Daily eating window') as HTMLSelectElement).value).toBe('10:30')
  expect(loadPlan(account).revision).toBe(0)
})
it.each(['membership', 'download'])('detects a newer plan during a draft %s check', async (step) => {
  await cloud()
  const u = user()
  await u.click(button('Schedule'))
  await u.selectOptions(screen.getByLabelText('Daily eating window'), '10:30')
  send
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(step === 'membership' ? load(2) : Response.json({ status: 'current' }))
  await u.click(button('Use schedule'))
  if (step === 'download') {
    expect(button('Discard draft and keep editing')).toBeTruthy()
    send.mockResolvedValueOnce(load(2)).mockResolvedValueOnce(Response.json({}, { status: 400 }))
    await u.click(button('Download my draft'))
  }
  expect(await screen.findByText('Newer plan available')).toBeTruthy()
  expect(screen.queryByText('Discard draft and keep editing')).toBeNull()
  await u.click(button('Keep editing'))
  await u.click(button('Use schedule'))
  expect(send.mock.calls.filter(([, req]) => JSON.parse(String(req?.body)).action === 'save')).toHaveLength(
    1,
  )
})

it('exports the revised schedule and the original conflict separately without another write', async () => {
  vi.stubGlobal('crypto', webcrypto)
  const capture = vi.fn((_file: Blob) => 'blob:recovered')
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = capture
      static revokeObjectURL = vi.fn()
    },
  )
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  try {
    await cloud()
    const u = user()
    await u.click(button('Schedule'))
    const change = async (time: string) => {
      await u.selectOptions(screen.getByLabelText('Daily eating window'), time)
      await u.click(button('Use schedule'))
    }
    send.mockResolvedValueOnce(Response.json({}, { status: 409 }))
    await change('10:30')
    await u.click(button('Keep editing'))
    await change('11:00')
    expect(send).toHaveBeenCalledTimes(2)
    expect(screen.queryByText('Discard draft and keep editing')).toBeNull()
    async function recoveredTime(label: string) {
      capture.mockClear()
      send
        .mockResolvedValueOnce(load(2))
        .mockResolvedValueOnce(Response.json({ status: 'history', weeks: [] }))
      await u.click(button(label))
      await waitFor(() => expect(capture).toHaveBeenCalledTimes(1))
      const file = capture.mock.calls[0][0]
      return JSON.parse(await file.text()).household.settings.exceptions['2026-06-14'].A.window_start
    }
    expect(await recoveredTime('Download my draft')).toBe('11:00')
    expect(await recoveredTime('Download earlier draft')).toBe('10:30')
    expect(send.mock.calls.map(([, req]) => JSON.parse(String(req?.body)).action)).toEqual([
      'read',
      'save',
      'read',
      'history',
      'read',
      'history',
    ])
  } finally {
    click.mockRestore()
  }
})
it('adopts a saved meal swap on focus, then clears the plan on revocation', async () => {
  await cloud()
  const updated = structuredClone(sample)
  updated.settings.swaps = [{ day: '2026-06-16', slot: 2, source: 'household', recipe: 'greek' }]
  const next = recordFor(updated, 2)
  send.mockResolvedValueOnce(load(2, next))
  fireEvent.focus(window)
  await waitFor(() =>
    expect(document.querySelectorAll('.meal-name strong')[2].textContent).toMatch(/Greek chicken/i),
  )
  send.mockResolvedValueOnce(Response.json({}, { status: 403 }))
  fireEvent.focus(window)
  expect(await screen.findByText('Cloud plan unavailable')).toBeTruthy()
  expect(screen.queryByText('Today’s meals')).toBeNull()
  expect(loadPlan(account).revision).toBe(0)
})
it('labels the separate local plan as an app copy on Android', async () => {
  const platform = vi.spyOn(notifications, 'android', 'get').mockReturnValue(true)
  try {
    const u = user()
    await cloud()
    await u.click(button('Sync settings'))
    await u.click(button('Switch to app copy'))
    expect(screen.getByText('Open this app’s plan?')).toBeTruthy()
    await u.click(button('Use app copy'))
    expect(screen.getByText('This app only')).toBeTruthy()
    expect(screen.queryByText(/browser copy/i)).toBeNull()
  } finally {
    platform.mockRestore()
  }
})

it('keeps cloud mode on network failure and never opens a different browser household automatically', async () => {
  const p = structuredClone(sample)
  p.settings.home.name = 'Unrelated plan'
  p.configured = true
  savePlan(p, account)
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  send.mockRejectedValueOnce(new Error())
  mount()
  expect(await screen.findByText('Cloud plan unavailable')).toBeTruthy()
  expect(screen.queryByText(/Unrelated plan/)).toBeNull()
  await user().click(button('Open browser copy'))
  expect(button('Sync devices')).toBeTruthy()
})

it('keeps the plan and draft when an edit is denied but membership is still valid', async () => {
  await cloud()
  const u = user()
  await u.click(button('Schedule'))
  await u.selectOptions(screen.getByLabelText('Daily eating window'), '10:30')
  send
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ status: 'current' }))
  await u.click(button('Use schedule'))
  expect(await screen.findByText(/Your access and saved plan are unchanged/)).toBeTruthy()
  expect(button('Download my draft')).toBeTruthy()
  await u.click(button('Keep editing'))
  expect((screen.getByLabelText('Daily eating window') as HTMLSelectElement).value).toBe('10:30')
})
it('explains a reserved profile before a restore, without requesting history or submitting changes', async () => {
  vi.stubGlobal('crypto', webcrypto)
  const u = user()
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  const active = recordFor(sample, 1)
  active.settings.home.profiles.B.personKey = house
  send.mockResolvedValueOnce(load(1, active))
  mount()
  await u.click(await screen.findByRole('button', { name: 'Backups' }))
  send.mockResolvedValueOnce(Response.json({ members: [], pending: [], departed: ['B'] }))
  const file = await exportBackup({ ...sample, revision: 2 })
  await u.upload(
    screen.getByLabelText('Backup file'),
    new File([file.text], 'backup.json', { type: 'application/json' }),
  )
  expect((await screen.findByText(/former member’s profile is reserved/)).textContent).toContain('rejoin')
  expect(screen.queryByRole('button', { name: 'Replace household' })).toBeNull()
  expect(send).toHaveBeenCalledTimes(2)
})

it('reserves invitations for returning adults, including a departure after the roster loaded', async () => {
  const u = user()
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  const members = [{ id: account, email: 'owner@example.test', profile: 'A', role: 'owner' }]
  const plan = recordFor(sample, 1)
  plan.settings.home.profiles['adult-c'] = { ...plan.settings.home.profiles.B, name: 'Adult C' }
  send
    .mockResolvedValueOnce(load(1, plan))
    .mockResolvedValueOnce(Response.json({ members, pending: [] }))
    .mockResolvedValueOnce(Response.json({ reason: 'departed' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ members, pending: [], departed: ['B'] }))
  render(
    <App today="2026-06-16" account={account} access={{ status: 'member', role: 'owner', profile: 'A' }} />,
  )
  await u.click(await screen.findByRole('button', { name: 'Sync settings' }))
  await u.click(button('Household access'))
  await u.click(await screen.findByRole('button', { name: 'Invite an adult' }))
  await u.type(screen.getByLabelText('Email address'), 'sam@example.test')
  await u.selectOptions(screen.getByLabelText('Their adult profile'), 'B')
  await u.click(button('Send invitation'))
  expect((await screen.findByRole('alert')).textContent).toContain('former member’s profile is reserved')
  await u.click(button('Go back'))
  await u.click(button('Refresh list'))
  expect(await screen.findByText(/former member’s profile is reserved/)).toBeTruthy()
  const options = (label: string) =>
    [...(screen.getByLabelText(label) as HTMLSelectElement).options].map((option) => option.value)
  await u.click(button('Change'))
  expect(options('Your adult profile')).toEqual(['', 'adult-c'])
  await u.click(button('Go back'))
  await u.click(button('Invite an adult'))
  expect(options('Their adult profile')).toEqual(['', 'B'])
})

it('maps linked profiles and pending invitations explicitly before replacing the cloud plan', async () => {
  vi.stubGlobal('crypto', webcrypto)
  const u = user()
  await cloud()
  await u.click(button('Backups'))
  const members = [{ id: account, email: 'owner@example.test', profile: 'A', role: 'owner' }]
  const pending = [{ id: house, email: 'guest@example.test', profile: 'B', expires: '2027-01-01' }]
  send
    .mockResolvedValueOnce(Response.json({ members, pending }))
    .mockResolvedValueOnce(Response.json({ status: 'history', weeks: [] }))
  const file = await exportBackup({ ...sample, revision: 2 })
  await u.upload(
    screen.getByLabelText('Backup file'),
    new File([file.text], 'backup.json', { type: 'application/json' }),
  )
  const owner = await screen.findByLabelText(/owner@example.test/)
  const invite = screen.getByLabelText(/guest@example.test/)
  const confirm = screen.getByRole('checkbox', { name: /Replace the entire household/ })
  expect((confirm as HTMLInputElement).disabled).toBe(true)
  await u.selectOptions(owner, '2. Adult B')
  expect((invite as HTMLSelectElement).options[2].disabled).toBe(true)
  await u.selectOptions(invite, '1. Adult A')
  await u.click(confirm)
  send.mockResolvedValueOnce(load(2))
  await u.click(button('Replace household'))
  const request = JSON.parse(String(send.mock.calls.at(-1)![1]?.body))
  expect(request).toMatchObject({
    action: 'save',
    restore: true,
    plan: {
      settings: { home: { lead: 'B', profiles: { A: { name: 'Adult B' }, B: { name: 'Adult A' } } } },
    },
  })
}, 12000)
it('explains a departure between preview and confirmation of a restore', async () => {
  vi.stubGlobal('crypto', webcrypto)
  const u = user()
  await cloud()
  await u.click(button('Backups'))
  send
    .mockResolvedValueOnce(Response.json({ members: [], pending: [] }))
    .mockResolvedValueOnce(Response.json({ status: 'history', weeks: [] }))
    .mockResolvedValueOnce(Response.json({ reason: 'departed' }, { status: 422 }))
  const file = await exportBackup({ ...sample, revision: 2 })
  await u.upload(
    screen.getByLabelText('Backup file'),
    new File([file.text], 'backup.json', { type: 'application/json' }),
  )
  await u.click(await screen.findByRole('checkbox', { name: /Replace the entire household/ }))
  await u.click(button('Replace household'))
  expect(await screen.findByText(/former member’s profile is reserved/)).toBeTruthy()
  expect(screen.queryByText(/remove access first/)).toBeNull()
})

it('downloads an interrupted restore with the imported revision and weeks after reconnecting', async () => {
  vi.stubGlobal('crypto', webcrypto)
  const download = vi.spyOn(backups, 'download').mockResolvedValue(true)
  try {
    const u = user()
    await cloud()
    await u.click(button('Backups'))
    const plan = recordFor(sample, 5)
    const week = snapshot(plan, calendar('2026-06-16').weeks[0], 5)
    const file = await exportBackup({ ...plan, history: [week] })
    send
      .mockResolvedValueOnce(Response.json({ members: [], pending: [] }))
      .mockResolvedValueOnce(Response.json({ status: 'history', weeks: [] }))
    await u.upload(
      screen.getByLabelText('Backup file'),
      new File([file.text], 'backup.json', { type: 'application/json' }),
    )
    await u.click(await screen.findByRole('checkbox', { name: /Replace the entire household/ }))
    send.mockRejectedValueOnce(new TypeError('Lost response'))
    await u.click(button('Replace household'))
    const submitted = JSON.parse(String(send.mock.calls.at(-1)![1]?.body))
    expect(submitted).toMatchObject({ restore: true, version: 1, plan: { revision: 6 } })
    send.mockResolvedValueOnce(load(2)).mockResolvedValueOnce(load(2))
    await u.click(await screen.findByRole('button', { name: 'Reconnect' }))
    await u.click(await screen.findByRole('button', { name: 'Download my draft' }))
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    const text = download.mock.calls[0][0]
    expect(JSON.parse(text).household).toEqual({ ...submitted.plan, revision: 5, history: submitted.weeks })
    expect((await previewBackup(text, '2026-06-16')).plan.history?.[0].revision).toBe(5)
    expect(send.mock.calls.slice(4).map(([, req]) => JSON.parse(String(req?.body)).action)).toEqual([
      'read',
      'read',
    ])
    await u.click(button('Keep editing'))
    await u.click(button('Cancel'))
    await u.click(button('Schedule'))
    await u.selectOptions(screen.getByLabelText('Daily eating window'), '10:30')
    await u.click(button('Use schedule'))
    expect(send).toHaveBeenCalledTimes(6)
    send.mockResolvedValueOnce(load(2))
    await u.click(button('Download earlier draft'))
    await waitFor(() => expect(download).toHaveBeenCalledTimes(2))
    expect(JSON.parse(download.mock.calls[1][0]).household).toEqual(JSON.parse(text).household)
    send.mockResolvedValueOnce(Response.json({}, { status: 403 }))
    await u.click(button('Download earlier draft'))
    await screen.findByText('Cloud plan unavailable')
    expect(download).toHaveBeenCalledTimes(2)
  } finally {
    download.mockRestore()
  }
}, 12000)
it('treats clearing one remaining grocery as a bulk action', async () => {
  await cloud()
  const u = user()
  await u.click(button('Groceries'))
  const first = screen.getAllByRole('checkbox', { name: /^Check / })[0]
  const response = recordFor(sample, 2)
  send.mockImplementationOnce(async (_, req) => {
    const { item } = JSON.parse(String(req?.body))
    response.shopping[item.week] = { [item.food]: item.purchase }
    return load(2, response)
  })
  await u.click(first)
  await u.click(await screen.findByRole('button', { name: 'Clear checks' }))
  send.mockResolvedValueOnce(Response.json({}, { status: 409 }))
  await u.click(button('Clear all'))
  expect(JSON.parse(String(send.mock.calls.at(-1)![1]?.body))).toMatchObject({ action: 'save', version: 2 })
  expect(screen.getByRole('alert').textContent).toMatch(/Another device/)
})
it('keeps Reconnect usable after a lost grocery save response and offers the draft without resending', async () => {
  await cloud()
  const u = user()
  await u.click(button('Groceries'))
  send.mockRejectedValueOnce(new TypeError('Lost response'))
  await u.click(screen.getAllByRole('checkbox', { name: /^Check / })[0])
  await screen.findByRole('button', { name: 'Reconnect' })
  // A hidden native modal can still block the entire document.
  expect(document.querySelector('dialog[open]')).toBeNull()
  const check = JSON.parse(String(send.mock.calls[1][1]?.body))
  expect(check).toMatchObject({ action: 'check', catalog: recordFor(sample).catalog })
  const confirmed = recordFor(sample, 2)
  const { week, food, purchase } = check.item
  confirmed.shopping[week] = { [food]: purchase }
  send.mockRejectedValueOnce(new TypeError('Still offline'))
  await u.click(button('Reconnect'))
  expect(document.querySelector('dialog[open]')).toBeNull()
  send.mockResolvedValueOnce(load(2, confirmed))
  await u.click(button('Reconnect'))
  expect(await screen.findByRole('button', { name: 'Download my draft' })).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toMatch(/Connection restored/)
  expect(screen.getByText('Newer plan available')).toBeTruthy()
  send.mockResolvedValueOnce(load(2, confirmed))
  await u.click(button('Load latest plan'))
  await u.click(button('Groceries'))
  expect(screen.getAllByRole('checkbox', { name: /^Check /, checked: true })).toHaveLength(1)
  expect(send.mock.calls.map(([, req]) => JSON.parse(String(req?.body)).action)).toEqual([
    'read',
    'check',
    'read',
    'read',
    'read',
  ])
})

it('keeps a lost check recoverable until explicitly discarded before another grocery save', async () => {
  await cloud()
  const u = user()
  await u.click(button('Groceries'))
  const groceries = () => screen.getAllByRole('checkbox', { name: /^Check / })
  send.mockResolvedValueOnce(Response.json({}, { status: 503 }))
  await u.click(groceries()[0])
  send.mockResolvedValueOnce(Response.json({ status: 'current' }))
  await u.click(await screen.findByRole('button', { name: 'Reconnect' }))
  await u.click(await screen.findByRole('button', { name: 'Keep editing' }))
  await u.click(groceries()[1])
  expect(screen.getByRole('alert').textContent).toContain('earlier draft')
  expect(send).toHaveBeenCalledTimes(3)
  expect(button('Download my draft')).toBeTruthy()
  await u.click(button('Discard draft and keep editing'))
  send.mockImplementationOnce(async (_, req) => {
    const { item } = JSON.parse(String(req?.body))
    const confirmed = recordFor(sample, 2)
    confirmed.shopping[item.week] = { [item.food]: item.purchase }
    return load(2, confirmed)
  })
  await u.click(groceries()[1])
  expect((groceries()[1] as HTMLInputElement).checked).toBe(true)
  expect((groceries()[0] as HTMLInputElement).checked).toBe(false)
  expect(screen.queryByText('Unconfirmed edit')).toBeNull()
})

it('suspends an open grocery editor offline and restores its unsaved input on reconnect', async () => {
  await cloud()
  const u = user()
  await u.click(button('Groceries'))
  await u.click(button('Store & budget'))
  await u.type(screen.getByLabelText('Weekly budget ($)'), '85')
  fireEvent(window, new Event('offline'))
  expect(document.querySelector('dialog[open]')).toBeNull()
  send.mockResolvedValueOnce(load(2))
  fireEvent(window, new Event('online'))
  expect(await screen.findByRole('dialog', { name: 'Store and budget' })).toBeTruthy()
  expect((screen.getByLabelText('Weekly budget ($)') as HTMLInputElement).value).toBe('85')
  expect(screen.getByText('Newer plan available')).toBeTruthy()
})

it('keeps failed offline removal visible in sync settings until the user retries', async () => {
  const u = user()
  const expires = Date.now() + 3600000
  const plan = recordFor(sample, 1)
  const savedAt = '2026-06-16T21:00:00Z'
  cacheCopy({ house, plan, savedAt, version: 1 }, account, expires, 'A', true)
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  send.mockResolvedValueOnce(load())
  render(<App today="2026-06-16" account={account} expires={expires} />)
  await u.click(await screen.findByRole('button', { name: 'Sync settings' }))
  const keep = screen.getByLabelText('Keep a read-only copy on this device') as HTMLInputElement
  expect(keep.checked).toBe(true)
  const remove = Storage.prototype.removeItem
  const blocked = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key) {
    if (key === offlineKey) throw new DOMException('Unavailable')
    remove.call(this, key)
  })
  try {
    await u.click(keep)
    expect(keep.checked).toBe(false)
    expect(readCopy()).toBeUndefined()
    expect(screen.getByText(/Couldn’t remove the offline copy/)).toBeTruthy()
    blocked.mockRestore()
    await u.click(button('Retry offline cleanup'))
    expect(screen.queryByText(/Couldn’t remove the offline copy/)).toBeNull()
    expect(localStorage.getItem(offlineKey)).toBeNull()
  } finally {
    blocked.mockRestore()
    forgetCopy()
  }
})

it('uses the trusted copy across a Sunday boundary when a new future week cannot be scheduled', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const savedAt = '2026-10-18T04:59:00.000Z'
    vi.setSystemTime(new Date(savedAt))
    const expires = Date.now() + 3600000
    const plan = recordFor(sample, 1)
    plan.settings.home.profiles.A.routine.window_start = '01:30'
    expect(() => calendar('2026-10-18', plan.settings)).toThrow(/clock change/)
    expect(cacheCopy({ house, plan, savedAt, version: 1 }, account, expires, 'A', true)).toBe(true)
    localStorage.setItem('meal-tally.sync.' + account, 'cloud')
    send.mockResolvedValueOnce(load(1, plan))
    render(<App today="2026-10-17" account={account} expires={expires} />)
    await screen.findByRole('button', { name: 'Sync settings' })
    vi.setSystemTime(new Date('2026-10-18T05:01:00.000Z'))
    fireEvent(window, new Event('offline'))
    expect(screen.getByText('Saved meal plan')).toBeTruthy()
    expect(screen.queryByText(/Saved weeks unavailable/)).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('closes a stale editor and blocks a recovery export after another member erases their data', async () => {
  await cloud()
  const u = user()
  const download = vi.spyOn(backups, 'download').mockResolvedValue(true)
  try {
    await u.click(button('Schedule'))
    await u.selectOptions(screen.getByLabelText('Daily eating window'), '10:30')
    send.mockResolvedValueOnce(Response.json({}, { status: 409 }))
    await u.click(button('Use schedule'))
    const clean = recordFor(sample, 2)
    clean.erasure = 'aaaa0000-0000-4000-8000-000000000002'
    delete clean.settings.home.profiles.B
    send.mockResolvedValueOnce(load(2, clean))
    await u.click(button('Download my draft'))
    expect(await screen.findByText(/closed older drafts/)).toBeTruthy()
    expect(screen.queryByText('Download my draft')).toBeNull()
    expect(screen.queryByText('Keep editing')).toBeNull()
    expect(download).not.toHaveBeenCalled()
  } finally {
    download.mockRestore()
  }
})
