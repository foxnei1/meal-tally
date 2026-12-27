// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { Invitation } from './Invitation'
import { recordFor, sample } from '../../data/planRecord'
import userEvent from '@testing-library/user-event'
import { HostedApp } from './HostedApp'
import { rememberDeletion } from './browserPlan'
import * as session from './session'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('requires consent before joining and keeps the plan hidden during review', async () => {
  const u = userEvent.setup()
  const id = '33333333-3333-4333-8333-333333333333'
  const send = vi.fn().mockResolvedValue(Response.json({ status: 'joined' }))
  const refresh = vi.fn()
  vi.stubGlobal('fetch', send)
  render(
    <Invitation
      pending={{ id, owner: 'alex@example.test', expires: '2027-02-01', status: 'pending' }}
      refresh={refresh}
      changed={vi.fn()}
    />,
  )
  expect(screen.getByText(/weigh-ins and food logs/)).toBeTruthy()
  await u.click(button('Join household'))
  expect(send).not.toHaveBeenCalled()
  await u.click(screen.getByRole('checkbox'))
  await u.click(button('Join household'))
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ action: 'join', consent: true, id })
  expect(refresh).toHaveBeenCalledTimes(1)
})

function mount(resendAfter?: number) {
  const sent: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session') return Response.json({ status: 'signed-out', resendAfter })
    if (url !== '/api/auth/link') throw new Error()
    sent.push(JSON.parse(String(init.body)).email)
    return Response.json({ status: 'sent' })
  })
  render(<HostedApp />)
  return sent
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })

it('shows the submitted address, permits a correction immediately and never resends on a status check', async () => {
  const user = userEvent.setup()
  const sent = mount()
  const field = await screen.findByLabelText('Email address')
  await user.type(field, 'Alex+wrong@example.test')
  await user.click(button('Email me a link'))
  expect(screen.getByText('alex+wrong@example.test')).toBeTruthy()
  expect((button(/Resend available/) as HTMLButtonElement).disabled).toBe(true)
  await user.click(button('Check sign-in status'))
  expect(sent).toEqual(['alex+wrong@example.test'])
  await user.click(button('Change email'))
  const edit = screen.getByLabelText('Email address')
  fireEvent.change(edit, { target: { value: 'ALEX+wrong@example.test' } })
  expect((button(/Try again in/) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(edit, { target: { value: 'alex@example.test' } })
  await user.click(button('Email me a link'))
  expect(sent).toEqual(['alex+wrong@example.test', 'alex@example.test'])
  expect(screen.getByText('alex@example.test')).toBeTruthy()
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('example.test')
})

it('explains dotted Gmail addresses before submitting and does not rewrite them', async () => {
  const sent = mount()
  const user = userEvent.setup()
  const field = await screen.findByLabelText('Email address')
  fireEvent.change(field, { target: { value: 'demo.person@gmail.com' } })
  expect(screen.getByText(/Gmail ignores dots/)).toBeTruthy()
  expect(sent).toEqual([])
  await user.click(button('Email me a link'))
  expect(sent).toEqual(['demo.person@gmail.com'])
})

it('lets a returning browser enter an address without restoring private email or sending on reload', async () => {
  const sent = mount(0)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Enter email again' }))
  expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe('')
  expect(sent).toEqual([])
})

it('restores verification instructions and signup mode after a reload without resending', async () => {
  const u = userEvent.setup()
  const send = vi.fn(async () =>
    Response.json({ status: 'signed-out', registration: true, pendingSignup: true, resendAfter: 0 }),
  )
  vi.stubGlobal('fetch', send)
  render(<HostedApp />)
  expect(await screen.findByText(/Use the confirmation link/)).toBeTruthy()
  await u.click(button('Enter email again'))
  expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe('')
  expect(button('Send verification link')).toBeTruthy()
  expect(send).toHaveBeenCalledTimes(1)
})

it('offers explicit signup without turning a mistyped sign-in into registration', async () => {
  const u = userEvent.setup()
  const mails: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session') return Response.json({ status: 'signed-out', registration: true })
    mails.push(JSON.parse(String(init.body)))
    return Response.json({ status: 'sent' })
  })
  render(<HostedApp />)
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: 'new@example.test' } })
  await u.click(button('Email me a link'))
  await u.click(button('Create account'))
  await u.click(button('Send verification link'))
  expect(mails).toEqual([{ email: 'new@example.test' }, { email: 'new@example.test', signup: true }])
  expect(screen.getByText(/Use the confirmation link/)).toBeTruthy()
})
const verified = {
  status: 'active',
  email: 'new@example.test',
  id: '22222222-2222-4222-8222-222222222222',
  tag: 'a'.repeat(43),
  expires: Date.now() + 3600000,
  registration: true,
}
it('waits for an explicit household choice and lets a verified adult decline a pending invitation', async () => {
  const u = userEvent.setup()
  let pending = true
  const inv = '33333333-3333-4333-8333-333333333333'
  const changes: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session')
      return Response.json({
        ...verified,
        membership: pending
          ? { status: 'pending', id: inv, owner: 'owner@example.test', expires: '2027-05-01' }
          : { status: 'unlinked' },
      })
    const body = JSON.parse(String(init.body))
    changes.push(body)
    pending = false
    return Response.json({ status: body.action === 'create' ? 'created' : 'declined' })
  })
  render(<HostedApp />)
  await u.click(await screen.findByRole('button', { name: 'Decline invitation' }))
  expect(changes).toEqual([])
  await u.click(button('Confirm decline'))
  const create = await screen.findByRole('button', { name: 'Create my household' })
  expect(changes).toEqual([{ action: 'decline', id: inv }])
  await u.click(create)
  expect(changes[1]).toEqual({ action: 'create', consent: true })
  localStorage.clear()
})
it('requires new consent and decline confirmation when an invitation is replaced on resume', async () => {
  const u = userEvent.setup()
  let id = '33333333-3333-4333-8333-333333333333'
  let owner = 'first@example.test'
  const send = vi.fn(async () =>
    Response.json({
      ...verified,
      membership: { status: 'pending', owner, id, expires: '2027-05-01' },
    }),
  )
  vi.stubGlobal('fetch', send)
  render(<HostedApp />)
  await u.click(await screen.findByRole('checkbox'))
  await u.click(button('Decline invitation'))
  expect(button('Confirm decline')).toBeTruthy()
  id = '44444444-4444-4444-8444-444444444444'
  owner = 'second@example.test'
  fireEvent(window, new Event('online'))
  await screen.findByText(owner)
  expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false)
  expect((button('Join household') as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByText('Confirm decline')).toBeNull()
  expect(send).toHaveBeenCalledTimes(2)
})

it('removes a departed adult’s planner immediately without a second logout request', async () => {
  localStorage.clear()
  const u = userEvent.setup()
  const house = '55555555-5555-4555-8555-555555555555'
  const notify = vi.fn()
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      postMessage = notify
      close = vi.fn()
    },
  )
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const logout = vi.fn()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session')
      return Response.json({
        ...verified,
        membership: { status: 'member', role: 'adult', profile: 'B', house, hasPlan: true },
      })
    if (url === '/api/household')
      return Response.json({
        status: 'loaded',
        house,
        version: 1,
        plan: recordFor(sample, 1),
        savedAt: '2026-12-26T17:00:00Z',
      })
    if (url === '/api/household/people') {
      expect(JSON.parse(String(init.body))).toEqual({ action: 'leave', house })
      return Response.json({ status: 'left' })
    }
    if (url === '/api/auth/logout') logout()
    throw new TypeError('Offline')
  })
  render(<HostedApp />)
  await screen.findByRole('button', { name: 'Sync settings' })
  await u.click(button('Account'))
  await u.click(button('Leave household'))
  await u.click(button('Leave and sign out'))
  expect(await screen.findByRole('button', { name: 'Create account' })).toBeTruthy()
  expect(logout).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledWith('changed')
  fireEvent(window, new Event('offline'))
  expect(screen.queryByText('Saved meal plan')).toBeNull()
  expect(screen.queryByText('Sync settings')).toBeNull()
})

it.each(['confirmed', 'unknown', 'rejected'])(
  'handles a %s account deletion after reconnect',
  async (outcome) => {
    const u = userEvent.setup()
    const notify = vi.fn()
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage = notify
        close = vi.fn()
      },
    )
    const key = 'meal-tally.household.' + verified.id
    const pref = 'meal-tally.sync.' + verified.id
    localStorage.setItem(key, 'this account')
    localStorage.setItem(pref, 'cloud')
    localStorage.setItem('meal-tally.household.other', 'other account')
    let submitted = false
    vi.stubGlobal('fetch', async (url: string) => {
      if (url === '/api/auth/session') {
        if (!submitted) return Response.json({ ...verified, membership: { status: 'unlinked' } })
        return Response.json({
          status: 'signed-out',
          registration: true,
          deletedAccount: outcome === 'confirmed' ? verified.id : undefined,
        })
      }
      expect(url).toBe('/api/auth/delete')
      submitted = true
      if (outcome === 'rejected') return Response.json({}, { status: 409 })
      throw new TypeError('Response interrupted')
    })
    const page = render(<HostedApp />)
    await u.click(await screen.findByRole('button', { name: 'Account' }))
    await u.click(button('Delete account'))
    await u.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await u.click(button('Permanently delete account'))
    if (outcome === 'rejected') fireEvent(window, new Event('online'))
    await screen.findByRole('button', { name: 'Create account' })
    expect(notify).toHaveBeenCalledTimes(1)
    const erase = 'Permanently erase this browser copy'
    if (outcome === 'unknown') {
      expect(localStorage.getItem(key)).toBe('this account')
      expect(screen.queryByText(/account has been deleted/)).toBeNull()
      page.unmount()
      render(<HostedApp />)
      await u.click(await screen.findByRole('button', { name: erase }))
    }
    if (outcome === 'confirmed') expect(screen.getByText(/account has been deleted/)).toBeTruthy()
    expect(screen.queryByText(erase)).toBeNull()
    expect(localStorage.getItem(key)).toBe(outcome === 'rejected' ? 'this account' : null)
    expect(localStorage.getItem(pref)).toBe(outcome === 'rejected' ? 'cloud' : null)
    expect(localStorage.getItem('meal-tally.household.other')).toBe('other account')
    expect(sessionStorage.length).toBe(0)
  },
)

it('handles an immediate 401 as soon as the active session tag is available', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ ...verified, membership: { status: 'unlinked' } }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ status: 'signed-out', registration: true }))
  vi.stubGlobal('fetch', fetch)
  const setTag = session.setSessionTag
  const tag = vi.spyOn(session, 'setSessionTag').mockImplementation((value) => {
    setTag(value)
    if (value) void session.shopFetch('/api/household', {})
  })
  try {
    render(<HostedApp />)
    await screen.findByRole('button', { name: 'Create account' })
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/session',
      '/api/household',
      '/api/auth/session',
    ])
  } finally {
    tag.mockRestore()
  }
})

it('notifies sibling tabs exactly once if a 401 starts the deletion recheck', async () => {
  const notify = vi.fn()
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      postMessage = notify
      close = vi.fn()
    },
  )
  let ended = false
  vi.stubGlobal('fetch', async () =>
    Response.json(
      ended
        ? { status: 'signed-out', registration: true, deletedAccount: verified.id }
        : { ...verified, membership: { status: 'unlinked' } },
    ),
  )
  render(<HostedApp />)
  await screen.findByRole('button', { name: 'Account' })
  ended = true
  fireEvent(window, new Event(session.recheck))
  await screen.findByText(/account has been deleted/)
  await userEvent.setup().click(button('Create account'))
  expect(notify).toHaveBeenCalledTimes(1)
})

it('keeps a previous unconfirmed deletion separate from a later normal sign-out', async () => {
  const u = userEvent.setup()
  const key = 'meal-tally.household.' + verified.id
  localStorage.setItem(key, 'this plan')
  rememberDeletion(verified.id)
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(
      url === '/api/auth/session'
        ? { ...verified, membership: { status: 'unlinked' } }
        : { status: 'signed-out', registration: true },
    ),
  )
  render(<HostedApp />)
  await u.click(await screen.findByRole('button', { name: 'Sign out' }))
  expect(await screen.findByText(/earlier request to delete this account/)).toBeTruthy()
  await u.click(button('Keep browser copy'))
  expect(localStorage.getItem(key)).toBe('this plan')
  expect(sessionStorage.length).toBe(0)
})

it('never offers a previous account’s pending cleanup to the next person signing out', async () => {
  const u = userEvent.setup()
  const key = 'meal-tally.household.' + verified.id
  localStorage.setItem(key, 'first plan')
  rememberDeletion(verified.id)
  const other = { ...verified, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'other@example.test' }
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(
      url === '/api/auth/session'
        ? { ...other, membership: { status: 'unlinked' } }
        : { status: 'signed-out', registration: true },
    ),
  )
  render(<HostedApp />)
  await u.click(await screen.findByRole('button', { name: 'Sign out' }))
  await screen.findByRole('button', { name: 'Create account' })
  expect(screen.queryByText('Permanently erase this browser copy')).toBeNull()
  expect(localStorage.getItem(key)).toBe('first plan')
  expect(sessionStorage.length).toBe(0)
})

it('keeps a failed confirmed cleanup visible until the browser permits removal', async () => {
  const key = 'meal-tally.household.' + verified.id
  localStorage.setItem(key, 'this account')
  const original = Storage.prototype.removeItem
  const storage = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (
    this: Storage,
    item,
  ) {
    if (item === key) throw new DOMException('Restricted storage')
    original.call(this, item)
  })
  vi.stubGlobal('fetch', async () =>
    Response.json({ status: 'signed-out', registration: true, deletedAccount: verified.id }),
  )
  try {
    render(<HostedApp />)
    expect(await screen.findByText(/Couldn’t remove the browser copy/)).toBeTruthy()
    expect(screen.queryByText('Keep browser copy')).toBeNull()
  } finally {
    storage.mockRestore()
  }
  await userEvent.setup().click(button('Permanently erase this browser copy'))
  expect(localStorage.getItem(key)).toBeNull()
  expect(screen.queryByText(/Couldn’t remove the browser copy/)).toBeNull()
})

it('requires typed deletion confirmation and removes only browser data for that account', async () => {
  const u = userEvent.setup()
  const key = 'meal-tally.household.' + verified.id
  localStorage.setItem(key, 'test')
  localStorage.setItem('meal-tally.household', 'other plan')
  const commands: unknown[] = []
  let deleted = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session')
      return Response.json(
        deleted
          ? { status: 'signed-out', registration: true }
          : { ...verified, membership: { status: 'unlinked' } },
      )
    commands.push(JSON.parse(String(init.body)))
    deleted = true
    return Response.json({ status: 'deleted' })
  })
  render(<HostedApp />)
  await u.click(await screen.findByRole('button', { name: 'Account' }))
  await u.click(button('Delete account'))
  expect((button('Permanently delete account') as HTMLButtonElement).disabled).toBe(true)
  expect(commands).toEqual([])
  await u.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
  await u.click(button('Permanently delete account'))
  expect(await screen.findByRole('button', { name: 'Create account' })).toBeTruthy()
  expect(commands).toEqual([{ scope: 'personal', house: null, confirm: 'DELETE', email: verified.email }])
  expect(localStorage.getItem(key)).toBeNull()
  expect(localStorage.getItem('meal-tally.household')).toBe('other plan')
  localStorage.clear()
})
