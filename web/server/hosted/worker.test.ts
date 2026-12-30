import { createHash } from 'node:crypto'
import { delivery, removeAccount } from '../../../supabase/functions/household-access/handler'
import { afterEach, expect, it, vi } from 'vitest'
import { cartEndpoint } from '../../../supabase/functions/kroger-cart/handler'
import { route, ShopperSession } from './worker'
import release from '../../android-release.json'
import { project, type Bindings, type State } from './http'
import { recordFor, sample } from '../../src/data/planRecord'

const origin = 'https://planner.example.test'
const id = '11111111-1111-4111-8111-111111111111'
const email = 'alex@example.test'
const cartKey = 'a'.repeat(64)
const pricingKey = 'b'.repeat(64)
const shopper = { id, email, email_confirmed_at: '2026-01-01T00:00:00Z' }
const access = {
  user: shopper,
  access_token: 'private-access',
  refresh_token: 'private-refresh',
  expires_in: 3600,
}
const callback = 'auth/callback?code=one-time-auth-code'
const items = [{ upc: '0001111041700', quantity: 2, modality: 'PICKUP' }]
afterEach(() => vi.restoreAllMocks())

function memory(): State {
  const entries = new Map<string, unknown>()
  let ready = Promise.resolve()
  return {
    storage: {
      get: async <T>(key: string) => structuredClone(entries.get(key)) as T | undefined,
      put: async (key, value) => {
        entries.set(key, structuredClone(value))
      },
      delete: async (key) => entries.delete(key),
      deleteAll: async () => {
        entries.clear()
      },
      setAlarm: async () => {},
      deleteAlarm: async () => {},
    },
    blockConcurrencyWhile(fn) {
      const result = ready.then(fn)
      ready = result.then(
        () => {},
        () => {},
      )
      return result
    },
  }
}
function fixture() {
  const objects = new Map<unknown, ShopperSession>()
  const vendor = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/token')
      ? Response.json({ access_token: 'private-cart', expires_in: 3600 })
      : new Response(null, { status: 204 }),
  )
  const edge = cartEndpoint(
    {
      KROGER_HOSTED_ORIGIN: origin,
      KROGER_CLIENT_ID: 'example',
      KROGER_CLIENT_SECRET: 'private-secret',
      KROGER_CART_TOKEN_SHA256: createHash('sha256').update(cartKey).digest('hex'),
    },
    vendor,
  )
  const send = vi.fn<typeof fetch>(async (url, init) => {
    if (init?.redirect !== 'error' || !String(url).startsWith(project + '/')) throw new Error()
    const path = new URL(String(url)).pathname
    if (path.endsWith('/otp') || path.endsWith('/logout')) return Response.json({})
    if (path.endsWith('/verify') || path.endsWith('/token')) return Response.json(access)
    if (path.endsWith('/user')) return Response.json(shopper)
    if (path.endsWith('/kroger-pricing')) return Response.json({ configured: true })
    if (path.endsWith('/kroger-cart')) return edge(new Request(url, init))
    throw new Error('Unexpected request')
  })
  const env: Bindings = {
    APP_ORIGIN: origin,
    PILOT_ACCOUNTS: JSON.stringify({ [id]: email }),
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    KROGER_CART_TOKEN: cartKey,
    KROGER_PROXY_TOKEN: pricingKey,
    AUTH_LIMIT: { limit: async () => ({ success: true }) },
    SHOPPERS: {
      idFromName: (n) => n,
      get(key) {
        if (!objects.has(key)) objects.set(key, new ShopperSession(memory(), env))
        return { fetch: (req) => objects.get(key)!.handle(req, send) }
      },
    },
  }
  function browser() {
    let cookie = '',
      tag = ''
    async function call(path: string, body?: unknown, overrides: Record<string, string> = {}) {
      const headers = {
        'x-meal-tally': path.startsWith('household')
          ? 'household'
          : path.startsWith('auth/')
            ? 'auth'
            : path.startsWith('kroger/cart/')
              ? 'cart'
              : 'pricing',
        'x-meal-session': tag,
        'content-type': 'application/json',
        origin,
        cookie,
        ...overrides,
      }
      const r = await route(
        new Request(origin + '/api/' + path, {
          method: body ? 'POST' : 'GET',
          headers,
          body: body ? JSON.stringify(body) : undefined,
        }),
        env,
        send,
      )
      expect(r.headers.get('cache-control')).toContain('no-store')
      const raw = await r.text()
      expect(raw).not.toMatch(/private-|ticket|verifier|sb_publishable|refresh_token|access_token/)
      expect(raw).not.toContain(cartKey)
      expect(raw).not.toContain(pricingKey)
      const result = raw.startsWith('{') ? JSON.parse(raw) : {}
      const set = r.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]
      if (result.tag) tag = result.tag
      return {
        result,
        status: r.status,
        set,
        location: r.headers.get('location'),
        retry: r.headers.get('retry-after'),
      }
    }
    async function login() {
      await call('auth/link', { email })
      const r = await call(callback)
      expect(r.status).toBe(303)
      expect(r.location).toBe('/#')
      expect((await call('auth/session')).result).toMatchObject({ id, email, status: 'active' })
      expect(r.set).toMatch(/^__Host-meal-session=[\w-]{43}; Secure; HttpOnly; SameSite=Lax; Path=\//)
      return { cookie, tag }
    }
    return { call, login }
  }
  return { env, vendor, send, browser, ...browser() }
}

it('serves the private Android installer only for an active web login', async () => {
  const { env, send, call } = fixture()
  const apk = vi.fn(async (_digest: string) => new Response('installer'))
  env.ANDROID_INSTALLER = { apk }
  const get = (cookie = '', tag = '') =>
    route(new Request(origin + '/api/android/download', {
      headers: { cookie, 'X-Meal-Session': tag, 'X-Meal-Tally': 'android' },
    }), env, send)
  expect((await get()).status).toBe(401)
  const info = () => call('android/release', undefined, { 'x-meal-tally': 'android' })
  expect((await info()).status).toBe(401)
  await call('auth/link', { email, download: true })
  const callbackResult = await call(callback)
  expect(callbackResult.location).toBe('/android#')
  const cookie = callbackResult.set!.split(';')[0]
  const tag = (await call('auth/session')).result.tag
  expect((await info()).result).toEqual(release)
  expect((await get(cookie)).status).toBe(401)
  expect(apk).not.toHaveBeenCalled()
  const file = await get(cookie, tag)
  expect(file.status).toBe(200)
  expect(file.headers.get('Content-Type')).toBe('application/vnd.android.package-archive')
  expect(file.headers.get('Content-Disposition')).toBe('attachment; filename="Meal-Tally-' + release.version + '.apk"')
  expect(file.headers.get('Cache-Control')).toContain('no-store')
  expect(await file.text()).toBe('installer')
  expect(apk).toHaveBeenCalledWith(release.sha256)
  apk.mockResolvedValueOnce(new Response(null, { status: 404 }))
  expect((await get(cookie, tag)).status).toBe(503)
  await call('auth/logout', {})
  expect((await get(cookie, tag)).status).toBe(401)
  expect(apk).toHaveBeenCalledTimes(2)
})

it.each(['limited', 'unconfigured', 'interrupted'])(
  'keeps the web installer destination after a %s email callback',
  async (failure) => {
    const { env, call } = fixture()
    await call('auth/link', { email, download: true })
    if (failure === 'limited') env.AUTH_LIMIT.limit = async () => ({ success: false })
    if (failure === 'unconfigured') env.SUPABASE_PUBLISHABLE_KEY = undefined
    if (failure === 'interrupted') env.SHOPPERS.get = () => { throw Error('Unavailable') }
    expect(await call(callback)).toMatchObject({ status: 303, location: '/android?signin=retry#', set: null })
    expect((await call('auth/android?code=example')).location).toBe('/?signin=retry#')
  },
)

it('keeps the install destination on a new signup without automatically creating a household', async () => {
  const { env, send, call } = fixture()
  env.HOUSEHOLD_ACCESS_TOKEN = 'test'
  env.SELF_SIGNUP = 'true'
  const apk = vi.fn(async () => new Response('installer'))
  env.ANDROID_INSTALLER = { apk }
  await call('auth/link', { email, signup: true, download: true })
  expect((await call('auth/session')).result.pendingSignup).toBe(true)
  send.mockResolvedValueOnce(Response.json(access))
  send.mockResolvedValueOnce(Response.json({ status: 'unlinked' }))
  expect((await call(callback)).location).toBe('/android#')
  send.mockResolvedValueOnce(Response.json({ status: 'unlinked' }))
  expect((await call('auth/session')).result.membership.status).toBe('unlinked')
  send.mockResolvedValueOnce(Response.json({ status: 'unlinked' }))
  expect((await call('android/download', undefined, { 'x-meal-tally': 'android' })).status).toBe(200)
  expect(apk).toHaveBeenCalledOnce()
})

it('only provisions after an approved reservation and sends invitations through Auth', async () => {
  const send = vi.fn<typeof fetch>()
  const invitation = '33333333-3333-4333-8333-333333333333'
  const denied = () => Response.json({ status: 'denied' })
  send.mockResolvedValueOnce(denied())
  expect(await delivery({ email, invitation }, project, 'key', send)).toEqual({ status: 'denied' })
  expect(send).toHaveBeenCalledTimes(1)
  send
    .mockResolvedValueOnce(Response.json({ status: 'provision' }))
    .mockResolvedValueOnce(Response.json({ id }))
    .mockResolvedValueOnce(Response.json({ status: 'eligible', id }))
  expect(await delivery({ email, invitation }, project, 'key', send)).toEqual({ status: 'sent' })
  expect(String(send.mock.calls[2][0])).toContain('/auth/v1/invite?redirect_to=')
  expect(JSON.parse(String(send.mock.calls[2][1]?.body))).toEqual({ email })
  send
    .mockResolvedValueOnce(Response.json({ status: 'eligible', id }))
    .mockResolvedValueOnce(Response.json(shopper))
    .mockResolvedValueOnce(Response.json({}))
  expect(await delivery({ email, invitation }, project, 'key', send)).toEqual({ status: 'sent' })
  expect(String(send.mock.calls[6][0])).toContain('/auth/v1/otp?redirect_to=')
  expect(JSON.parse(String(send.mock.calls[6][1]?.body))).toEqual({ email, create_user: false })
})
it('reports a departed reservation to the owner without trying to deliver a replacement invitation', async () => {
  const { call, send, env, login } = fixture()
  await login()
  env.HOUSEHOLD_ACCESS_TOKEN = 'private-bridge'
  const auth = () => Response.json({ status: 'member', role: 'owner', profile: 'A' })
  send.mockClear()
  send
    .mockResolvedValueOnce(auth())
    .mockResolvedValueOnce(Response.json({ status: 'roster', members: [], pending: [], departed: ['B'] }))
  expect((await call('household/people', { action: 'list' })).result.departed).toEqual(['B'])
  send
    .mockResolvedValueOnce(auth())
    .mockResolvedValueOnce(Response.json({ status: 'conflict', reason: 'departed' }))
  const failed = await call('household/people', {
    action: 'invite', email: 'replacement@example.test', profile: 'B',
  })
  expect(failed.status).toBe(409)
  expect(failed.result.reason).toBe('departed')
  for (const details of [{}, { departed: ['B'] }]) {
    send
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(Response.json({ status: 'conflict', ...details }))
    const ordinary = await call('household/people', {
      action: 'invite', email: 'adult@example.test', profile: 'B',
    })
    expect(ordinary.status).toBe(409)
    expect(ordinary.result).toEqual({ error: 'That address or profile is unavailable.' })
  }
  expect(send).toHaveBeenCalledTimes(8)
})

it('only resends a pending code to the address from the owner roster', async () => {
  const { call, send, env, login } = fixture()
  await login()
  env.HOUSEHOLD_ACCESS_TOKEN = 'private-bridge'
  const pending = { id: '44444444-4444-4444-8444-444444444444', email: 'sam@example.test' }
  const auth = () => Response.json({ status: 'member', role: 'owner', profile: 'A' })
  send.mockResolvedValueOnce(auth())
  expect((await call('household/people', { action: 'resend', id: pending.id, email })).status).toBe(400)
  send
    .mockResolvedValueOnce(auth())
    .mockResolvedValueOnce(Response.json({ status: 'roster', members: [], pending: [pending] }))
    .mockResolvedValueOnce(Response.json({ status: 'sent' }))
  expect((await call('household/people', { action: 'resend', id: pending.id })).result.delivered).toBe(true)
  expect(JSON.parse(String(send.mock.calls.at(-1)?.[1]?.body))).toEqual({
    invitation: pending.id,
    email: pending.email,
  })
})
it('keeps pending invitees out of shopping and plans, then checks live membership on each request', async () => {
  const { call, send, env } = fixture()
  const guest = { id: '33333333-3333-4333-8333-333333333333', email: 'invited@example.test' }
  const invite = '44444444-4444-4444-8444-444444444444'
  env.HOUSEHOLD_ACCESS_TOKEN = 'private-bridge'
  let state = 'pending'
  send.mockImplementation(async (url, init) => {
    const path = String(url)
    if (path.endsWith('/household-access')) return Response.json({ status: 'eligible', id: guest.id })
    if (path.endsWith('/verify')) return Response.json({ ...access, user: { ...shopper, ...guest } })
    if (path.endsWith('/meal_people')) {
      const { command } = JSON.parse(String(init?.body))
      if (command.action === 'join') {
        expect(command.proof).toMatch(/^[a-f0-9]{64}$/)
        state = 'member'
        return Response.json({ status: 'joined' })
      }
      return Response.json(
        state === 'member'
          ? { status: state, role: 'adult', profile: 'B' }
          : { status: state, id: invite, owner: email, expires: '2027-01-01' },
      )
    }
    throw new Error('Unexpected request')
  })
  expect(
    (await call('auth/invite', { email: guest.email, token: '12345678' })).result.membership.status,
  ).toBe('pending')
  expect((await call('kroger/status')).status).toBe(403)
  expect((await call('household', { action: 'read', known: null })).status).toBe(403)
  expect((await call('household/people', { action: 'join', id: invite })).status).toBe(400)
  expect(
    (await call('household/people', { action: 'join', id: invite, consent: true })).result.status,
  ).toBe('joined')
  expect((await call('auth/session')).result.membership.profile).toBe('B')
  expect((await call('household/people', { action: 'list' })).status).toBe(403)
  expect(
    (await call('household', { action: 'save', house: id, version: 1, plan: recordFor(sample, 2) })).status,
  ).toBe(403)
  state = 'denied'
  expect((await call('kroger/status')).status).toBe(401)
  expect((await call('auth/session')).result.status).toBe('signed-out')
})

it('requires the correct session and a valid plan before calling the private household RPC', async () => {
  const { login, call, send } = fixture()
  const read = { action: 'read', known: null }
  expect((await call('household', read)).status).toBe(401)
  await login()
  send.mockClear()
  expect((await call('household', read, { 'x-meal-session': 'wrong' })).status).toBe(401)
  expect((await call('household', read, { origin: 'https://elsewhere.test' })).status).toBe(403)
  expect((await call('household', { ...read, user: id })).status).toBe(400)
  const save = { action: 'save', house: id, version: 0, plan: recordFor(sample, 1) }
  expect(
    (await call('household', { ...save, plan: { ...save.plan, token: 'private-token' } })).status,
  ).toBe(400)
  expect(send).not.toHaveBeenCalled()
  send.mockResolvedValueOnce(
    Response.json({ status: 'loaded', version: 0, house: id, savedAt: null, plan: null }),
  )
  expect((await call('household', read)).result).toMatchObject({ status: 'loaded', version: 0 })
  expect(send.mock.calls[0][0]).toBe(project + '/rest/v1/rpc/meal_read')
  expect(new Headers(send.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer private-access')
  send.mockResolvedValueOnce(Response.json({ status: 'conflict' }))
  expect((await call('household', save)).status).toBe(409)
  expect(send.mock.calls[1][0]).toBe(project + '/rest/v1/rpc/meal_write')
  send.mockResolvedValueOnce(Response.json({ status: 'denied' }))
  expect((await call('household', read)).status).toBe(403)
  send.mockResolvedValueOnce(new Response('private-details', { status: 500 }))
  expect((await call('household', read)).status).toBe(503)
})
it('rejects stale writes before any RPC but reads m1a.1 plans and accepts reviewed restores', async () => {
  const { login, call, send } = fixture()
  await login()
  send.mockClear()
  const previous = '5b24a7372e00cf55b7b92a85724c42e1a334dc12a56d67ce28b4300243f378ec'
  const plan = recordFor(sample, 2)
  const target = { house: id, version: 1 }
  const stale = { ...target, plan: { ...plan, catalog: previous } }
  const check = { action: 'check', ...target, item: { week: '2026-12-13', food: 'rice', purchase: null } }
  for (const request of [
    { action: 'save', ...stale },
    { action: 'edit', ...stale },
    { action: 'save', ...stale, restore: true, weeks: [] },
    check,
    { ...check, catalog: previous },
  ]) {
    expect((await call('household', request)).status).toBe(400)
  }
  expect(send).not.toHaveBeenCalled()
  const old = { ...target, status: 'loaded', plan: { ...stale.plan, revision: 1 } }
  send.mockResolvedValueOnce(Response.json(old))
  const read = await call('household', { action: 'read', known: null })
  expect(read.result.plan).toEqual({ ...plan, revision: 1 })
  send.mockResolvedValueOnce(Response.json(old))
  expect((await call('household', { ...check, catalog: plan.catalog })).status).toBe(200)
  expect(send.mock.calls[1][0]).toBe(project + '/rest/v1/rpc/meal_write')
  send.mockResolvedValueOnce(Response.json({ ...old, version: 2, plan }))
  const restore = { action: 'save', ...target, restore: true, weeks: [], plan }
  expect((await call('household', restore)).status).toBe(200)
  expect(send.mock.calls[2][0]).toBe(project + '/rest/v1/rpc/meal_publish')
  send.mockResolvedValueOnce(Response.json({ status: 'linked', reason: 'departed' }))
  const blocked = await call('household', restore)
  expect(blocked.status).toBe(422)
  expect(blocked.result.reason).toBe('departed')
})
it('requires the registered origin and a valid session before contacting either Kroger relay', async () => {
  const { env, send, call } = fixture()
  expect((await call('auth/session')).result.status).toBe('signed-out')
  expect((await call('kroger/status')).status).toBe(401)
  expect((await call('kroger/cart/start', {})).status).toBe(401)
  expect((await call('auth/link', { email }, { origin: 'https://elsewhere.test' })).status).toBe(403)
  expect((await call('auth/link', { email }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
  expect((await call('other')).status).toBe(404)
  expect((await call('auth/link', { email: 'other@example.test' })).result.status).toBe('sent')
  expect((await call(callback)).location).toBe('/?signin=retry#')
  env.AUTH_LIMIT.limit = async () => ({ success: false })
  expect(await call('auth/link', { email })).toMatchObject({
    status: 429,
    result: { limit: 'requests' },
    retry: '60',
  })
  env.APP_ORIGIN = 'http://planner.example.test'
  expect((await call('auth/session')).status).toBe(503)
  expect(send).not.toHaveBeenCalled()
})
it('restores the inbox prompt on reload and keeps a pending link usable after a rejected resend', async () => {
  const { send, call } = fixture()
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  const link = await call('auth/link', { email })
  clock.mockReturnValue(now + 45000)
  expect((await call('auth/session')).result).toEqual({ status: 'signed-out', resendAfter: 15 })
  send.mockResolvedValueOnce(
    Response.json(
      {
        error_code: 'over_email_send_rate_limit',
        msg: 'For security purposes, you can only request this after 15 seconds.',
      },
      { status: 429 },
    ),
  )
  expect(await call('auth/link', { email })).toMatchObject({
    status: 429,
    result: { limit: 'resend' },
    set: null,
    retry: '15',
  })
  clock.mockReturnValue(now + 80000)
  expect((await call('auth/session')).result.resendAfter).toBe(0)
  send.mockResolvedValueOnce(
    Response.json({ code: 'over_email_send_rate_limit', message: 'private-details' }, { status: 429 }),
  )
  expect(await call('auth/link', { email })).toMatchObject({
    status: 429,
    result: { limit: 'email' },
    set: null,
    retry: null,
  })
  const legacy = link.set!.split(';')[0].replace(/\.\d{10}$/, '')
  expect((await call('auth/session', undefined, { cookie: legacy })).result.resendAfter).toBe(0)
  expect((await call(callback, undefined, { cookie: legacy })).location).toBe('/#')
})
it('forwards only safe retry times and keeps network limits distinct from email limits', async () => {
  const { send, call } = fixture()
  const now = Date.UTC(2026, 11, 12)
  vi.spyOn(Date, 'now').mockReturnValue(now)
  send.mockResolvedValueOnce(
    new Response(null, {
      status: 429,
      headers: {
        'x-sb-error-code': 'over_email_send_rate_limit',
        'Retry-After': new Date(now + 72000).toUTCString(),
      },
    }),
  )
  expect(await call('auth/link', { email })).toMatchObject({ result: { limit: 'email' }, retry: '72' })
  send.mockResolvedValueOnce(
    Response.json({ code: 'over_request_rate_limit' }, { status: 429, headers: { 'Retry-After': '23' } }),
  )
  expect(await call('auth/link', { email })).toMatchObject({ result: { limit: 'requests' }, retry: '23' })
  send.mockResolvedValueOnce(
    new Response('private-details', { status: 429, headers: { 'Retry-After': '9999999' } }),
  )
  expect(await call('auth/link', { email })).toMatchObject({ result: { limit: 'requests' }, retry: null })
})
it('never creates accounts and matches both the confirmed email and the immutable account ID', async () => {
  const { send, call } = fixture()
  expect((await call('auth/link', { email })).status).toBe(200)
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({
    email,
    create_user: false,
    code_challenge_method: 's256',
  })
  expect(new URL(String(send.mock.calls[0][0])).searchParams.get('redirect_to')).toBe(
    origin + '/api/auth/callback',
  )
  for (const change of [
    { id: '22222222-2222-4222-8222-222222222222' },
    { email: 'other@example.test' },
    { email_confirmed_at: null },
    { is_anonymous: true },
  ]) {
    send.mockResolvedValueOnce(Response.json({ ...access, user: { ...shopper, ...change } }))
    const denied = await call(callback)
    expect(denied.status).toBe(303)
    expect(denied.location).toBe('/?signin=retry#')
    expect(denied.set).toBeNull()
  }
})
it('rechecks access, renews only once and invalidates just this browser on logout', async () => {
  const { login, browser, call, send } = fixture()
  const time = vi.spyOn(Date, 'now')
  const now = Date.now()
  const original = await login()
  const second = browser()
  const other = await second.login()
  expect((await call('kroger/status', undefined, { 'x-meal-session': other.tag })).status).toBe(401)
  expect((await call('kroger/status?action=search')).status).toBe(400)
  expect((await call('kroger/status')).result).toEqual({ configured: true, hosted: true })
  expect(new Headers(send.mock.calls.at(-1)?.[1]?.headers).get('authorization')).toBe(
    'Bearer ' + pricingKey,
  )
  time.mockReturnValue(now + 310000)
  await call('auth/session')
  expect(send.mock.calls.at(-1)?.[0]).toBe(project + '/auth/v1/user')
  time.mockReturnValue(now + 3600000)
  await Promise.all([call('auth/session'), call('auth/session')])
  expect(send.mock.calls.filter(([u]) => String(u).includes('grant_type=refresh_token'))).toHaveLength(1)
  expect((await call('auth/logout', {})).set).toContain('Max-Age=0')
  expect((await call('auth/session', undefined, { cookie: original.cookie })).result.status).toBe(
    'signed-out',
  )
  expect((await second.call('auth/session')).result.status).toBe('active')
  time.mockReturnValue(now + 8 * 86400000)
  expect((await second.call('auth/session')).result.status).toBe('signed-out')
})
it('blocks a removed pilot account immediately and keeps failures separate from local mode', async () => {
  const { env, call, login, send } = fixture()
  await login()
  env.PILOT_ACCOUNTS = JSON.stringify({ [id]: 'other@example.test' })
  expect((await call('kroger/cart/status')).status).toBe(401)
  expect((await call('auth/session')).result.status).toBe('signed-out')
  expect(send).toHaveBeenCalledTimes(2)
  env.PILOT_ACCOUNTS = undefined
  expect((await call('auth/session')).status).toBe(503)
})

it.each(['auth/android', 'kroger/cart/android'])(
  'clears query and fragment before showing Android browser help for %s',
  async (path) => {
    const { env, send, vendor } = fixture()
    const request = new Request(origin + '/api/' + path + '?code=example&state=pending#error=expired')
    const redirect = await route(request, env, send)
    expect(redirect.status).toBe(303)
    expect(redirect.headers.get('location')).toBe('/api/auth/android-help#')
    const help = await route(new Request(origin + redirect.headers.get('location')), env, send)
    expect(help.status).toBe(200)
    expect(await help.text()).toContain('Enable supported links')
    for (const response of [redirect, help]) {
      expect(response.headers.has('set-cookie')).toBe(false)
      expect(response.headers.get('cache-control')).toContain('no-store')
      expect(response.headers.get('referrer-policy')).toBe('no-referrer')
    }
    expect(send).not.toHaveBeenCalled()
    expect(vendor).not.toHaveBeenCalled()
  },
)

it('strips callback URLs during an incomplete deployment without opening the API', async () => {
  const { env, send } = fixture()
  env.PILOT_ACCOUNTS = undefined
  const request = (path: string) => route(new Request(origin + '/api/' + path + '?code=example'), env, send)
  expect((await request('auth/session')).status).toBe(503)
  expect((await request('auth/callback')).headers.get('location')).toBe('/?signin=retry#')
  expect((await request('auth/android')).headers.get('location')).toBe('/api/auth/android-help#')
  expect((await request('kroger/cart/callback')).headers.get('location')).toBe('/api/kroger/cart/result#')
  expect(send).not.toHaveBeenCalled()
})

it('routes Android sign-in and Kroger through dedicated paths and requires the originating session', async () => {
  const { call, send, browser, vendor } = fixture()
  await call('auth/link', { email, android: true })
  expect(new URL(String(send.mock.calls[0][0])).searchParams.get('redirect_to')).toBe(origin + '/api/auth/android')
  const native = 'auth/android?code=one-time-auth-code'
  expect((await browser().call(native)).location).toBe('/?signin=retry#')
  expect((await call(native, undefined, { 'x-meal-tally': '' })).location).toBe('/api/auth/android-help#')
  expect(send).toHaveBeenCalledOnce()
  expect((await call(native)).location).toBe('/#')
  expect((await call('auth/session')).result.status).toBe('active')
  const start = await call('kroger/cart/start', { android: true })
  const params = new URL(start.result.url).searchParams
  expect(params.get('redirect_uri')).toBe(origin + '/api/kroger/cart/android')
  const query = '?state=' + params.get('state') + '&code=allow'
  await call('kroger/cart/callback' + query)
  expect((await call('kroger/cart/status')).result.status).toBe('pending')
  const again = await call('kroger/cart/start', { android: true })
  const next = new URL(again.result.url).searchParams
  await call('kroger/cart/android' + query)
  expect(vendor).not.toHaveBeenCalled()
  const valid = 'kroger/cart/android?state=' + next.get('state') + '&code=new'
  await call(valid)
  await call(valid)
  expect(vendor).toHaveBeenCalledOnce()
  expect(new URLSearchParams(String(vendor.mock.calls[0][1]?.body)).get('redirect_uri')).toBe(next.get('redirect_uri'))
  expect((await call('kroger/cart/status')).result.status).toBe('connected')
})

it('clears the cart callback URL even when the session is gone', async () => {
  const { env, send } = fixture()
  const callback = new Request(origin + '/api/kroger/cart/callback?code=example&state=pending#expired')
  const redirect = await route(callback, env, send)
  expect(redirect.status).toBe(303)
  expect(redirect.headers.get('location')).toBe('/api/kroger/cart/result#')
  const result = await route(new Request(origin + redirect.headers.get('location')), env, send)
  expect(await result.text()).toContain('Connect Kroger to try again')
  expect(send).not.toHaveBeenCalled()
})

it('binds the HTTPS callback to one login and submits each cart intent at most once', async () => {
  const { login, call, vendor, browser } = fixture()
  await login()
  const other = browser()
  await other.login()
  const start = await call('kroger/cart/start', {})
  const p = new URL(start.result.url).searchParams
  expect(p.get('redirect_uri')).toBe(origin + '/api/kroger/cart/callback')
  const callback = 'kroger/cart/callback?code=allow&state=' + p.get('state')
  await other.call(callback)
  await call(callback + '&state=second')
  expect(vendor).not.toHaveBeenCalled()
  const redirect = await call(callback)
  expect(redirect.status).toBe(303)
  expect(redirect.location).toBe('/api/kroger/cart/result#')
  await call(callback)
  expect(vendor).toHaveBeenCalledTimes(1)
  const token = new URLSearchParams(String(vendor.mock.calls[0][1]?.body))
  expect(token.get('redirect_uri')).toBe(p.get('redirect_uri'))
  expect(createHash('sha256').update(token.get('code_verifier')!).digest('base64url')).toBe(
    p.get('code_challenge'),
  )
  const { intent } = (await call('kroger/cart/status')).result
  expect((await other.call('kroger/cart/status')).result.status).toBe('signed-out')
  expect((await call('kroger/cart/add', { items: [], intent })).status).toBe(400)
  const attempts = await Promise.all([
    call('kroger/cart/add', { items, intent }),
    call('kroger/cart/add', { items, intent }),
  ])
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409])
  expect((await call('kroger/cart/status')).result.status).toBe('added')
  expect(vendor).toHaveBeenCalledTimes(2)
  const another = (await call('kroger/cart/another', {})).result.intent
  vendor.mockRejectedValueOnce(new Error('Timeout'))
  expect((await call('kroger/cart/add', { items, intent: another })).result.status).toBe('uncertain')
  expect((await call('kroger/cart/add', { items, intent: another })).status).toBe(409)
  expect(vendor).toHaveBeenCalledTimes(3)
  expect((await call('kroger/cart/disconnect', {})).result.status).toBe('signed-out')
})
it('keeps hosted redirects disabled until the Edge Function has an exact HTTPS origin', async () => {
  const { login, call, env } = fixture()
  await login()
  for (const origin of [
    undefined,
    'http://test.invalid',
    'https://test.invalid/path',
    'https://test.invalid/',
  ]) {
    const edge = cartEndpoint({
      KROGER_CLIENT_ID: 'sample',
      KROGER_CLIENT_SECRET: 'sample',
      KROGER_HOSTED_ORIGIN: origin,
      KROGER_CART_TOKEN_SHA256: createHash('sha256').update(cartKey).digest('hex'),
    })
    const request = (fields: object) =>
      new Request(project + '/functions/v1/kroger-cart', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + cartKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          challenge: 'a'.repeat(43),
          state: 'b'.repeat(43),
          hosted: true,
          ...fields,
        }),
      })
    expect((await edge(request({}))).status).toBe(503)
    expect((await edge(request({ redirect_uri: 'https://test.invalid/' }))).status).toBe(400)
  }
  env.KROGER_CART_TOKEN = undefined
  expect((await call('kroger/cart/status')).result.status).toBe('unconfigured')
  expect((await call('kroger/cart/start', {})).status).toBe(503)
})
it('binds the email link to a secure cookie and exchanges the code only with the fixed project', async () => {
  const { call, send, browser } = fixture()
  const requested = await call('auth/link', { email })
  expect(requested.set).toContain('Secure; HttpOnly; SameSite=Lax; Path=/')
  expect(requested.set).not.toContain(email)
  expect((await browser().call(callback)).location).toBe('/?signin=retry#')
  expect((await call(callback + '&code=duplicate')).location).toBe('/?signin=retry#')
  expect(send).toHaveBeenCalledTimes(1)
  const signedIn = await call(callback)
  expect(signedIn.location).toBe('/#')
  expect(send.mock.calls[1][0]).toBe(project + '/auth/v1/token?grant_type=pkce')
  const proof = JSON.parse(String(send.mock.calls[1][1]?.body))
  expect(proof.auth_code).toBe('one-time-auth-code')
  expect(createHash('sha256').update(proof.code_verifier).digest('base64url')).toBe(
    JSON.parse(String(send.mock.calls[0][1]?.body)).code_challenge,
  )
  expect((await call(callback)).location).toBe('/?signin=retry#')
  expect(send).toHaveBeenCalledTimes(2)
})

function publicFixture() {
  const instance = fixture()
  const { env, send } = instance
  const owner = { ...shopper, id: '66666666-6666-4666-8666-666666666666', email: 'new@example.test' }
  const house = '77777777-7777-4777-8777-777777777777'
  env.HOUSEHOLD_ACCESS_TOKEN = 'private-bridge'
  env.SELF_SIGNUP = 'true'
  const state = { member: false, shared: false, verified: true, deleted: false }
  send.mockImplementation(async (url, init) => {
    const path = String(url)
    if (path.includes('/auth/v1/otp?')) return Response.json({})
    if (path.includes('/auth/v1/token?'))
      return Response.json({
        ...access,
        user: { ...owner, email_confirmed_at: state.verified ? shopper.email_confirmed_at : null },
      })
    if (path.endsWith('/auth/v1/user')) return Response.json(owner)
    if (path.endsWith('/meal_account')) {
      const { command } = JSON.parse(String(init?.body))
      if (command.action === 'status')
        return Response.json(
          state.member
            ? { status: 'member', house, role: 'owner', profile: null, hasPlan: true }
            : { status: 'unlinked' },
        )
      if (command.action === 'create') {
        expect(command.plan).toEqual(recordFor(sample, 1))
        state.member = true
        return Response.json({ status: 'created', house })
      }
      if (command.action === 'delete_check')
        return Response.json({ status: state.shared ? 'shared' : 'ready', guarded: true, erasureReady: true })
    }
    if (path.endsWith('/household-access')) {
      expect(JSON.parse(String(init?.body))).toEqual({ action: 'delete', access: access.access_token })
      state.deleted = true
      return Response.json({ status: 'deleted' })
    }
    throw Error('Unexpected service')
  })
  const signup = async () => {
    await instance.call('auth/link', { email: owner.email, signup: true })
    expect((await instance.call(callback)).location).toBe('/#')
    return (await instance.call('auth/session')).result
  }
  return { ...instance, owner, house, state, signup }
}

it('restores the signup prompt without retaining an address in the session response', async () => {
  const { call, owner } = publicFixture()
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  await call('auth/link', { email: owner.email, signup: true })
  clock.mockReturnValue(now + 15000)
  expect((await call('auth/session')).result).toEqual({
    status: 'signed-out',
    registration: true,
    pendingSignup: true,
    resendAfter: 45,
  })
  await call('auth/link', { email: owner.email })
  expect((await call('auth/session')).result.pendingSignup).toBeUndefined()
})

it('only requests registration on explicit opt-in and enforces verified PKCE before onboarding', async () => {
  const { call, env, send, owner, state, signup } = publicFixture()
  env.SELF_SIGNUP = 'false'
  expect((await call('auth/link', { email: owner.email, signup: true })).status).toBe(403)
  expect(send).not.toHaveBeenCalled()
  env.SELF_SIGNUP = 'true'
  expect((await call('auth/session')).result).toEqual({ status: 'signed-out', registration: true })
  await call('auth/link', { email: owner.email })
  expect(JSON.parse(String(send.mock.calls.at(-1)![1]!.body)).create_user).toBe(false)
  state.verified = false
  await call('auth/link', { email: owner.email, signup: true })
  expect(JSON.parse(String(send.mock.calls.at(-1)![1]!.body))).toMatchObject({
    email: owner.email,
    create_user: true,
    code_challenge_method: 's256',
  })
  expect((await call(callback)).location).toBe('/?signin=retry#')
  state.verified = true
  expect(await signup()).toMatchObject({ membership: { status: 'unlinked' } })
  expect((await call('household', { action: 'read', known: null })).status).toBe(403)
  expect((await call('kroger/status')).status).toBe(403)
  const create = { action: 'create', consent: true }
  expect((await call('household/people', { ...create, house: id })).status).toBe(400)
  expect((await call('household/people', create, { 'x-meal-session': 'invalid' })).status).toBe(401)
  expect((await call('household/people', create)).result.status).toBe('created')
  expect((await call('household/people', create)).status).toBe(409)
  expect((await call('auth/session')).result.membership).toMatchObject({ role: 'owner', hasPlan: true })
  state.member = false
  expect((await call('auth/session')).result.status).toBe('signed-out')
})
it('keeps reads, edits and history tied to the signed-in household', async () => {
  const { call, send, state, signup } = publicFixture()
  state.member = true
  await signup()
  const fallback = send.getMockImplementation()!
  const reads = vi.fn(() => Response.json({ status: 'loaded', house: id, plan: null, version: 0 }))
  send.mockImplementation(async (url, init) =>
    String(url).endsWith('/meal_read') ? reads() : fallback(url, init),
  )
  expect((await call('household', { action: 'read', known: null })).status).toBe(403)
  const target = { house: id, version: 1 }
  expect((await call('household', { action: 'read', known: target })).status).toBe(403)
  expect((await call('household', { action: 'history', ...target, offset: 0 })).status).toBe(403)
  expect((await call('household', { action: 'edit', ...target, plan: recordFor(sample, 2) })).status).toBe(
    403,
  )
  expect(reads).toHaveBeenCalledTimes(1)
})

it('requires a new login for a pre-registration session that lacks a household ID', async () => {
  const { env, send, login, call } = fixture()
  env.HOUSEHOLD_ACCESS_TOKEN = 'private-bridge'
  const fallback = send.getMockImplementation()!
  const member = { status: 'member', role: 'owner', profile: 'A' }
  send.mockImplementation(async (url, init) => {
    if (String(url).endsWith('/meal_people')) return Response.json(member)
    if (String(url).endsWith('/meal_account')) return Response.json({ ...member, house: id })
    return fallback(url, init)
  })
  await login()
  env.SELF_SIGNUP = 'true'
  expect((await call('auth/session')).result.status).toBe('signed-out')
  await login()
  expect((await call('auth/session')).result.membership.house).toBe(id)
})

it('ends an adult session on confirmed leave even when the upstream logout is unavailable', async () => {
  const { send, signup, house, call } = publicFixture()
  const fallback = send.getMockImplementation()!
  let left = false
  send.mockImplementation(async (url, init) => {
    if (String(url).endsWith('/meal_account')) {
      const { command } = JSON.parse(String(init?.body))
      if (command.action === 'leave') {
        expect(command.house).toBe(house)
        left = true
        return Response.json({ status: 'left' })
      }
      return Response.json({ status: 'member', role: 'adult', profile: 'B', house })
    }
    if (String(url).includes('/logout')) throw new Error('offline')
    return fallback(url, init)
  })
  const { tag } = await signup()
  const result = await call('household/people', { action: 'leave', house })
  expect(left).toBe(true)
  expect(result.result.status).toBe('left')
  expect(result.set).toContain('Max-Age=0')
  expect((await call('auth/session', undefined, { 'x-meal-session': tag })).result.status).toBe(
    'signed-out',
  )
})

it.each(['delete', 'membership'])(
  'retains refreshed credentials after a rejected %s request',
  async (failure) => {
    const { call, send, signup, owner } = publicFixture()
    const fallback = send.getMockImplementation()!
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    await signup()
    const renewals: string[] = []
    const credentials: (string | null)[] = []
    send.mockImplementation(async (url, init) => {
      if (String(url).includes('grant_type=refresh_token')) {
        renewals.push(JSON.parse(String(init?.body)).refresh_token)
        return Response.json({ ...access, user: owner, refresh_token: 'rotated', access_token: 'new' })
      }
      if (String(url).endsWith('/meal_account')) {
        credentials.push(new Headers(init?.headers).get('Authorization'))
        if (failure === 'membership' && credentials.length === 1) throw new TypeError('Unavailable')
      }
      return fallback(url, init)
    })
    clock.mockReturnValue(now + 3600001)
    const result = await call('auth/delete', {
      confirm: 'DELETE',
      scope: 'personal',
      house: null,
      email: owner.email,
    })
    expect(result.status).toBe(failure === 'delete' ? 403 : 503)
    expect((await call('auth/session')).result.status).toBe('active')
    expect(renewals).toEqual([access.refresh_token])
    expect(credentials).toEqual(['Bearer new', 'Bearer new'])
  },
)

it('keeps the account intact when a legacy database only confirms the preflight', async () => {
  const { call, owner, send, signup, state } = publicFixture()
  await signup()
  send
    .mockResolvedValueOnce(Response.json({ status: 'unlinked' }))
    .mockResolvedValueOnce(Response.json({ status: 'ready', guarded: true }))
  const result = await call('auth/delete', {
    scope: 'personal',
    house: null,
    confirm: 'DELETE',
    email: owner.email,
  })
  expect(result.status).toBe(503)
  expect(state.deleted).toBe(false)
  expect((await call('auth/session')).result.status).toBe('active')
})

it('binds deletion to the logged-in address, household, role and a recent login', async () => {
  const { call, house, state, owner, signup } = publicFixture()
  state.member = true
  const payload = { scope: 'owner', house, confirm: 'DELETE', email: owner.email }
  await signup()
  expect((await call('auth/delete', { ...payload, email })).status).toBe(400)
  expect((await call('auth/delete', { ...payload, house: id })).status).toBe(409)
  expect((await call('auth/delete', { ...payload, id })).status).toBe(400)
  state.shared = true
  expect((await call('auth/delete', payload)).status).toBe(409)
  state.shared = false
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 601000)
  expect((await call('auth/delete', payload)).status).toBe(403)
  expect(state.deleted).toBe(false)
  clock.mockRestore()
  await signup()
  const result = await call('auth/delete', payload)
  expect(result.set).toContain('Max-Age=0')
  expect(result.result.status).toBe('deleted')
  expect(state.deleted).toBe(true)
  expect((await call('auth/session')).result.status).toBe('signed-out')
})
it('recovers only the deletion notice when the browser missed the cookie-clearing response', async () => {
  const { call, owner, browser } = publicFixture()
  await call('auth/link', { email: owner.email, signup: true })
  const cookie = (await call(callback)).set!.split(';')[0]
  await call('auth/session')
  const payload = { scope: 'personal', house: null, email: owner.email, confirm: 'DELETE' }
  expect((await call('auth/delete', payload)).status).toBe(200)
  expect((await call('auth/session', undefined, { cookie })).result).toEqual({
    status: 'signed-out',
    registration: true,
    deletedAccount: owner.id,
  })
  expect((await call('household', { action: 'read', known: null }, { cookie })).status).toBe(401)
  expect((await browser().call('auth/session')).result).toEqual({
    status: 'signed-out',
    registration: true,
  })
})

it('the account bridge derives its deletion target from the authenticated Supabase user', async () => {
  const send = vi.fn<typeof fetch>()
  const input = { action: 'delete', access: 'user-access' }
  const wrongTarget = { ...input, id }
  expect((await removeAccount(wrongTarget, project, 'admin-key', send)).status).toBe('denied')
  expect(send).not.toHaveBeenCalled()
  send.mockResolvedValueOnce(Response.json(shopper)).mockResolvedValueOnce(Response.json({}))
  expect(await removeAccount(input, project, 'admin-key', send)).toEqual({ status: 'deleted' })
  expect(new Headers(send.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer user-access')
  expect(send.mock.calls[1][0]).toBe(project + '/auth/v1/admin/users/' + id)
  expect(send.mock.calls[1][1]?.method).toBe('DELETE')
})
