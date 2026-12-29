// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { HostedApp } from './HostedApp'
import { newDemo } from './reviewSession'
import { openLink } from '../../native/links'
import { cacheCopy, offlineKey } from '../../data/offline'
import { recordFor, sample } from '../../data/planRecord'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})

it('uses reservation guidance only for blocked demo invitations', async () => {
  const demo = newDemo('owner')
  const { tag } = await (await demo('/api/auth/session', {})).json()
  const people = (body: object) =>
    demo('/api/household/people', {
      headers: { 'X-Meal-Session': tag },
      body: JSON.stringify(body),
    })
  const { members } = await (await people({ action: 'list' })).json()
  const removed = await people({ action: 'remove', id: members.find((m: { role: string }) => m.role === 'adult').id })
  expect((await removed.json()).departed).toEqual(['B'])
  const invite = (email: string) => people({ action: 'invite', email, profile: 'B' })
  const replacement = await invite('guest@example.test')
  expect(replacement.status).toBe(409)
  expect(await replacement.json()).toMatchObject({ reason: 'departed' })
  for (const address of ['owner@example.test', 'bad-address', 'other@example.org']) {
    const invalid = await invite(address)
    expect(invalid.status).toBe(409)
    expect(await invalid.json()).not.toHaveProperty('reason')
  }
  expect((await invite('ADULT@example.test')).status).toBe(200)
  const duplicate = await invite('adult@example.test')
  expect(duplicate.status).toBe(409)
  expect(await duplicate.json()).not.toHaveProperty('reason')
})

it('isolates simultaneous owner and adult visits, simulates a cart and starts fresh after deletion', async () => {
  const send = vi.fn()
  vi.stubGlobal('fetch', send)
  async function start(role: 'owner' | 'adult') {
    const demo = newDemo(role)
    const session = await (await demo('/api/auth/session', {})).json()
    const run = (path: string, input: unknown = {}) =>
      demo('/api/' + path, {
        headers: { 'X-Meal-Session': session.tag },
        body: JSON.stringify(input),
      })
    const read = async () => (await run('household', { action: 'read' })).json()
    return { run, session, read, house: session.membership.house }
  }
  const a = await start('owner')
  const b = await start('adult')
  expect(a.house).not.toBe(b.house)
  expect(a.session.membership.profile).toBe('A')
  expect(b.session.membership.profile).toBe('B')
  const data = await a.read()
  expect((await b.run('household', { action: 'history', house: a.house })).status).toBe(403)
  expect((await b.run('household/people', { action: 'list' })).status).toBe(403)
  const offers = await (await b.run('kroger/search?term=avocado')).json()
  expect(offers.products[0].soldBy).toBe('unit')
  const { intent } = await (await a.run('kroger/cart/start')).json()
  expect((await (await a.run('kroger/cart/add', { intent })).json()).status).toBe('added')
  expect((await (await b.run('kroger/cart/status')).json()).status).toBe('signed-out')
  const remove = ({ run, session, house }: typeof a) =>
    run('auth/delete', {
      confirm: 'DELETE',
      scope: session.membership.role,
      email: session.email,
      house,
    })
  expect((await remove(a)).status).toBe(409)
  expect((await remove(b)).status).toBe(200)
  expect((await b.run('household', { action: 'read' })).status).toBe(401)
  expect(await a.read()).toEqual(data)
  const c = await start('adult')
  expect(c.house).not.toBe(b.house)
  expect((await c.read()).version).toBe(1)
  expect(send).not.toHaveBeenCalled()
})

it('keeps live storage, sign-in links and API calls out of an active and ended demo', async () => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const send = vi.fn(async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session') return Response.json({ status: 'signed-out', review: true })
    if (url === '/api/review' && init.credentials === 'omit') return Response.json({ status: 'demo' })
    throw Error('Unexpected service request')
  })
  vi.stubGlobal('fetch', send)
  render(<HostedApp />)
  fireEvent.click(await screen.findByRole('button', { name: 'Reviewer demo' }))
  fireEvent.change(screen.getByLabelText('Demo access code'), { target: { value: crypto.randomUUID() } })
  fireEvent.click(screen.getByRole('button', { name: 'Start demo' }))
  await screen.findByText(/Demo .*owner@example.test/, {}, { timeout: 5000 })
  await screen.findByText(/Synced/, {}, { timeout: 5000 })
  const other = crypto.randomUUID()
  cacheCopy(
    {
      house: crypto.randomUUID(),
      version: 1,
      plan: recordFor({ ...sample, configured: true }, 1),
      savedAt: new Date().toISOString(),
    },
    other,
    Date.now() + 3600000,
    'A',
    true,
  )
  const prior = localStorage.getItem(offlineKey)
  expect(prior).toContain(other)
  sessionStorage.setItem('meal-tally.deleting', other)
  fireEvent(document, new Event('visibilitychange'))
  await openLink(location.origin + '/api/auth/android?code=testing')
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  await screen.findByText(/Demo ended/)
  expect(localStorage.getItem(offlineKey)).toBe(prior)
  expect(sessionStorage.getItem('meal-tally.deleting')).toBe(other)
  expect(send.mock.calls.map(([url]) => url)).toEqual(['/api/auth/session', '/api/review'])
}, 15000)
