// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://meal-tally.turntally-family.workers.dev/"}
import { afterEach, it, expect, vi } from 'vitest'
import { createHash, webcrypto } from 'node:crypto'
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react'
import { openLink } from '../../native/links'
import release from '../../../android-release.json'
import { Invitation } from './Invitation'
import { recordFor, sample } from '../../data/planRecord'
import { cacheCopy, readCopy, offlineKey, forgetCopy } from '../../data/offline'
import userEvent from '@testing-library/user-event'
import { HostedApp } from './HostedApp'
import { rememberDeletion, removeBrowserPlan } from './browserPlan'
import * as session from './session'
import * as notifications from '../../native/notifications'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  forgetCopy()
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

it('reports an expired or interrupted native link after the session recheck without resending', async () => {
  const sent = mount(12)
  await screen.findByText('Check your email')
  await openLink(location.origin + '/api/auth/android?error=expired')
  expect((await screen.findByRole('alert')).textContent).toContain('fresh link')
  expect(sent).toEqual([])
})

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
it('offers the Android link on the website and asks for real sign-in at the download page', async () => {
  const u = userEvent.setup()
  const request = vi.fn(async (url: string, _init: RequestInit) =>
    Response.json(url.endsWith('/link') ? { status: 'sent' } : { status: 'signed-out', review: true }),
  )
  vi.stubGlobal('fetch', request)
  render(<HostedApp />)
  await screen.findByLabelText('Email address')
  const path = screen.getByRole('link', { name: 'Get the Android app' }).getAttribute('href')!
  expect(path).toBe('/android')
  cleanup()
  window.history.replaceState(null, '', path)
  try {
    render(<HostedApp />)
    const email = await screen.findByLabelText('Email address')
    expect(screen.getByText(/Google Advanced Protection/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'use Meal Tally in your browser' }).getAttribute('href')).toBe('/')
    expect(screen.queryByRole('button', { name: /Download APK|Reviewer demo/ })).toBeNull()
    fireEvent.change(email, { target: { value: 'test@example.test' } })
    await u.click(button('Email me a link'))
    expect(JSON.parse(String(request.mock.calls.at(-1)![1].body)).download).toBe(true)
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

it('redeems an invitation on the website without joining or leaving the installer', async () => {
  window.history.replaceState(null, '', '/android')
  const requests: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url)
    if (url === '/api/auth/session') return Response.json({ status: 'signed-out', registration: true })
    if (url === '/api/auth/invite') return Response.json({
      ...verified,
      membership: {
        status: 'pending', id: '33333333-3333-4333-8333-333333333333',
        owner: 'owner@example.test', expires: '2027-05-01',
      },
    })
    if (url === '/api/android/release') return Response.json(release)
    throw Error('Unexpected request')
  })
  try {
    render(<HostedApp />)
    const invite = await screen.findByRole('link', { name: 'Have an invitation code?' })
    expect(invite.getAttribute('href')).toBe('/android?invite')
    cleanup()
    window.history.replaceState(null, '', invite.getAttribute('href'))
    render(<HostedApp />)
    fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: verified.email } })
    fireEvent.change(screen.getByLabelText('Invitation code'), { target: { value: '123456' } })
    fireEvent.click(button('Sign in to download'))
    await screen.findByRole('button', { name: /Download APK/ })
    expect(location.pathname + location.search).toBe('/android')
    expect(screen.getByRole('link', { name: 'Review household sharing' }).getAttribute('href')).toBe('/')
    expect(requests).toEqual(['/api/auth/session', '/api/auth/session', '/api/auth/invite', '/api/android/release'])
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

it('opens the planner from account help on the standalone installer', async () => {
  window.history.replaceState(null, '', '/android')
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(url === '/api/android/release' ? release : { ...verified, membership: { status: 'unlinked' } }),
  )
  const navigate = vi.fn((event: Event) => {
    const allowed = !event.defaultPrevented
    event.preventDefault() // jsdom cannot navigate
    return allowed
  })
  try {
    render(<HostedApp />)
    fireEvent.click(await screen.findByRole('button', { name: 'Account' }))
    const account = within(screen.getByRole('dialog', { name: 'Your account' }))
    fireEvent.click(account.getByRole('link', { name: 'Privacy policy' }))
    const planner = screen.getByRole('link', { name: 'Open planner' })
    expect(planner.getAttribute('href')).toBe('/')
    window.addEventListener('click', navigate, { once: true })
    fireEvent.click(planner)
    expect(navigate).toHaveReturnedWith(true)
  } finally {
    window.removeEventListener('click', navigate)
    window.history.replaceState(null, '', '/')
  }
})

it('checks the full APK digest before saving and cancels an in-flight download on sign-out', async () => {
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/android')
  const metadata = { ...release, bytes: 3, sha256: createHash('sha256').update('apk').digest('hex') }
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const create = vi.fn(() => 'blob:verified')
  vi.stubGlobal('crypto', webcrypto)
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = create
    static revokeObjectURL = vi.fn()
  })
  const apk = (body: string) => new Response(body, {
    headers: { 'Content-Type': 'application/vnd.android.package-archive' },
  })
  let attempts = 0
  let signal: AbortSignal | null | undefined
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session') return Response.json({ ...verified, membership: { status: 'unlinked' } })
    if (url === '/api/auth/logout') return Response.json({ status: 'signed-out' })
    if (url === '/api/android/release') return Response.json(metadata)
    if (url !== '/api/android/download') throw Error('Unexpected request')
    if (++attempts === 1) return apk('bad')
    if (attempts === 2) return apk('apk')
    signal = init.signal
    return new Promise<Response>((_, reject) =>
      init.signal?.addEventListener('abort', () => reject(Error('Canceled')), { once: true }),
    )
  })
  try {
    render(<HostedApp />)
    const get = await screen.findByRole('button', { name: /Download APK/ })
    expect(screen.getByRole('link', { name: 'use Meal Tally in your browser' }).getAttribute('href')).toBe('/')
    await user.click(get)
    expect((await screen.findByRole('alert')).textContent).toContain('verify the installer')
    expect(create).not.toHaveBeenCalled()
    await user.click(get)
    await screen.findByText(/File verified/)
    expect(clicked).toHaveBeenCalledOnce()
    expect(clicked.mock.instances[0]).toMatchObject({ download: 'Meal-Tally-' + release.version + '.apk' })
    await user.click(get)
    await user.click(button('Sign out'))
    await screen.findByLabelText('Email address')
    expect(signal?.aborted).toBe(true)
    expect(create).toHaveBeenCalledOnce()
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

it('rejects an incomplete installer and returns to sign-in on expiry', async () => {
  window.history.replaceState(null, '', '/android/')
  let requests = 0
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url === '/api/auth/session')
      return Response.json(requests === 2 ? { status: 'signed-out' } : { ...verified, membership: { status: 'unlinked' } })
    if (url === '/api/android/release') return Response.json(release)
    expect(url).toBe('/api/android/download')
    expect(new Headers(options.headers).get('X-Meal-Session')).toBe(verified.tag)
    requests++
    return requests === 1
      ? new Response('incomplete', { headers: { 'content-type': 'application/vnd.android.package-archive' } })
      : Response.json({}, { status: 401 })
  })
  try {
    render(<HostedApp />)
    const apk = await screen.findByRole('button', { name: /Download APK/ })
    fireEvent.click(apk)
    expect((await screen.findByRole('alert')).textContent).toContain('verify the installer')
    fireEvent.click(apk)
    await screen.findByLabelText('Email address')
    expect(screen.queryByRole('button', { name: /Download APK/ })).toBeNull()
    expect(requests).toBe(2)
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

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
  await screen.findByRole('button', { name: 'Sync settings' }, { timeout: 5000 })
  await u.click(button('Account'))
  await u.click(button('Leave household'))
  expect(screen.getByText(/Only you can be invited back/)).toBeTruthy()
  await u.click(screen.getByRole('link', { name: 'how to request data removal' }))
  await u.click(button('Back to account'))
  await u.click(button('Leave and sign out'))
  expect(await screen.findByRole('button', { name: 'Create account' })).toBeTruthy()
  expect(logout).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledWith('changed')
  fireEvent(window, new Event('offline'))
  expect(screen.queryByText('Saved meal plan')).toBeNull()
  expect(screen.queryByText('Sync settings')).toBeNull()
})

const house = '55555555-5555-4555-8555-555555555555'
const plan = {
  house,
  version: 1,
  plan: recordFor({ ...sample, configured: true }, 1),
  savedAt: '2026-12-26T17:00:00Z',
}

it('keeps a conflicted schedule draft mounted across both account help pages', async () => {
  const u = userEvent.setup()
  const saves = vi.fn()
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session')
      return Response.json({
        ...verified,
        membership: { status: 'member', role: 'owner', profile: 'A', house, hasPlan: true },
      })
    if (url !== '/api/household') throw new TypeError('Offline')
    const request = JSON.parse(String(init.body))
    if (request.action === 'read' && !request.known) return Response.json({ status: 'loaded', ...plan })
    if (request.action === 'read' || request.action === 'watch') return Response.json({ status: 'current' })
    if (request.action === 'history') return Response.json({ status: 'history', weeks: [] })
    saves()
    return Response.json({}, { status: 409 })
  })
  render(<HostedApp />)
  await screen.findByRole('button', { name: 'Sync settings' }, { timeout: 5000 })
  await u.click(button('Schedule'))
  await u.selectOptions(screen.getByLabelText('Daily eating window'), '10:30')
  await u.click(button('Use schedule'))
  await screen.findByRole('button', { name: 'Download my draft' })
  await u.click(button('Keep editing'))
  const schedule = screen.getByLabelText('Daily eating window')
  for (const name of ['Privacy policy', 'Account deletion']) {
    await u.click(button('Account'))
    await u.click(screen.getByRole('link', { name }))
    const help = within(screen.getByRole('dialog', { name }))
    expect(help.getByRole('heading', { level: 1 })).toBeTruthy()
    await u.click(help.getByRole('link', { name: 'Open planner' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByLabelText('Daily eating window')).toBe(schedule)
    expect((schedule as HTMLSelectElement).value).toBe('10:30')
  }
  await u.click(button('Review'))
  expect(button('Download my draft')).toBeTruthy()
  expect(saves).toHaveBeenCalledOnce()
}, 15000)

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

it('warns about an offline Android restart when both storage areas are read-only', async () => {
  vi.spyOn(notifications, 'android', 'get').mockReturnValue(true)
  cacheCopy(plan, verified.id, verified.expires, 'A', true)
  const fail = () => {
    throw new DOMException('Read-only storage')
  }
  const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(fail)
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail)
  vi.stubGlobal('fetch', async () =>
    Response.json({ status: 'signed-out', registration: true, deletedAccount: verified.id }),
  )
  try {
    render(<HostedApp />)
    const warning = await screen.findByText(/Couldn’t remove the app copy/)
    expect(screen.getByText(/App copies stay here after sign-out/)).toBeTruthy()
    expect(warning.textContent).toContain('app storage in Android Settings')
    expect(warning.textContent).toContain('reappear if you restart offline')
    expect(warning.textContent).not.toContain('browser')
    expect(localStorage.getItem(offlineKey)).toContain(verified.id)
    expect(readCopy()).toBeUndefined()
  } finally {
    remove.mockRestore()
    write.mockRestore()
  }
  await userEvent.setup().click(button('Permanently erase this app copy'))
  expect(localStorage.getItem(offlineKey)).toBeNull()
  expect(screen.queryByText(/Couldn’t remove the app copy/)).toBeNull()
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

it.each(['deleted', 'signed-out'])(
  'suppresses an offline copy even when removal fails and retries after %s',
  async (outcome) => {
    cacheCopy(plan, verified.id, verified.expires, 'A', true)
    expect(readCopy()?.account).toBe(verified.id)
    const remove = Storage.prototype.removeItem
    const failure = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (
      this: Storage,
      key,
    ) {
      if (key === offlineKey) throw new DOMException('Restricted storage')
      remove.call(this, key)
    })
    vi.stubGlobal('fetch', async () =>
      Response.json({
        status: 'signed-out',
        registration: true,
        deletedAccount: outcome === 'deleted' ? verified.id : undefined,
      }),
    )
    const app = render(<HostedApp />)
    const name = outcome === 'deleted' ? 'Permanently erase this browser copy' : 'Retry offline cleanup'
    const retry = await screen.findByRole('button', { name })
    expect(readCopy()).toBeUndefined()
    expect(localStorage.getItem(offlineKey)).not.toContain(verified.id)
    failure.mockRestore()
    await userEvent.setup().click(retry)
    expect(screen.queryByRole('button', { name })).toBeNull()
    expect(localStorage.getItem(offlineKey)).toBeNull()
    app.unmount()
    vi.stubGlobal('fetch', async () => { throw new TypeError('Offline') })
    render(<HostedApp />)
    expect(await screen.findByText(/No saved cloud plan/)).toBeTruthy()
    expect(screen.queryByText(/Offline · Read only/)).toBeNull()
  },
)

it('blocks reads across an offline restart and protects a new account during a late retry', async () => {
  cacheCopy(plan, verified.id, verified.expires, 'A', true)
  const other = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  const replacement = JSON.stringify({ ...readCopy(), account: other, member: 'B' })
  const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new DOMException('Read only')
  })
  const set = Storage.prototype.setItem
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
    if (this === localStorage) throw new DOMException('Read only')
    set.call(this, key, value)
  })
  expect(removeBrowserPlan(verified.id)).toBe(false)
  expect(localStorage.getItem(offlineKey)).toContain(verified.id)
  expect(readCopy()).toBeUndefined()
  vi.stubGlobal('fetch', async () => { throw new TypeError('Offline') })
  render(<HostedApp />)
  const retry = await screen.findByRole('button', { name: 'Retry offline cleanup' })
  expect(screen.queryByText(/Offline · Read only/)).toBeNull()
  remove.mockRestore()
  write.mockRestore()
  localStorage.setItem(offlineKey, replacement)
  await userEvent.setup().click(retry)
  expect(removeBrowserPlan(verified.id)).toBe(true)
  expect(readCopy()?.account).toBe(other)
})

it('keeps failed removal retryable in the offline viewer', async () => {
  cacheCopy(plan, verified.id, verified.expires, 'A', true)
  vi.stubGlobal('fetch', async () => { throw new TypeError('Offline') })
  render(<HostedApp />)
  const u = userEvent.setup()
  const remove = await screen.findByRole('button', { name: 'Remove offline copy from this device' })
  const failure = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {})
  await u.click(remove)
  expect(readCopy()).toBeUndefined()
  expect(screen.queryByText(/Offline copy removed/)).toBeNull()
  expect(screen.queryByText(/Offline · Read only/)).toBeNull()
  failure.mockRestore()
  await u.click(button('Retry offline cleanup'))
  expect(localStorage.getItem(offlineKey)).toBeNull()
  expect(screen.queryByText(/Couldn’t remove the offline copy/)).toBeNull()
})

it('opens account settings from the deletion page without submitting a request', async () => {
  history.replaceState(null, '', '/?account=delete')
  const request = vi.fn().mockImplementation(async () =>
    Response.json({ ...verified, membership: { status: 'unlinked' } }),
  )
  vi.stubGlobal('fetch', request)
  render(<HostedApp />)
  expect(await screen.findByRole('button', { name: 'Delete account' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Privacy policy' }).getAttribute('href')).toBe('/privacy/')
  expect(screen.getByRole('link', { name: 'Account deletion' }).getAttribute('href')).toBe('/delete-account/')
  fireEvent.click(screen.getByRole('link', { name: 'Privacy policy' }))
  const policy = within(screen.getByRole('dialog', { name: 'Privacy policy' }))
  fireEvent.click(policy.getByRole('link', { name: 'Account and data deletion' }))
  const help = screen.getByRole('dialog', { name: 'Account deletion' })
  fireEvent.click(within(help).getByRole('link', { name: 'Open Meal Tally account settings' }))
  fireEvent.click(button('Delete account'))
  const field = screen.getByLabelText('Type DELETE to confirm') as HTMLInputElement
  fireEvent.change(field, { target: { value: 'DEL' } })
  fireEvent.click(screen.getByRole('link', { name: 'how to request data removal' }))
  fireEvent(screen.getByRole('dialog', { name: 'Account deletion' }), new Event('cancel', { cancelable: true }))
  expect(screen.getByLabelText('Type DELETE to confirm')).toBe(field)
  expect(field.value).toBe('DEL')
  expect(screen.queryByRole('dialog', { name: 'Account deletion' })).toBeNull()
  expect(request).toHaveBeenCalledOnce()
  expect(request.mock.calls[0][0]).toBe('/api/auth/session')
  expect(location.search).toBe('')
})

it('requires typed deletion confirmation and removes only browser data for that account', async () => {
  const u = userEvent.setup()
  const key = 'meal-tally.household.' + verified.id
  localStorage.setItem(key, 'test')
  localStorage.setItem('meal-tally.household', 'other plan')
  const prefs = 'meal-tally.reminders.' + JSON.stringify([verified.id, 'house', 'B'])
  localStorage.setItem(prefs, '{}')
  localStorage.setItem('meal-tally.reminders.["other","house","B"]', 'keep')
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
  expect(localStorage.getItem(prefs)).toBeNull()
  expect(localStorage.getItem('meal-tally.reminders.["other","house","B"]')).toBe('keep')
  localStorage.clear()
})
