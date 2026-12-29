import { calendar, householdToday } from '../../app/calendar'
import { snapshot, mergeHistory, historySchema } from '../../data/history'
import { checked, recordFor, sample } from '../../data/planRecord'
import { parse } from 'valibot'
import type { Roster } from '../sync/accessClient'
import type { Session } from './session'
import type { CartSession } from '../../../server/cart-contract'

// One store per successful demo login. No fetch, localStorage, cookies or
// server tokens. Every request is handled here or rejected, never forwarded.
export function newDemo(role: 'owner' | 'adult') {
  const owner = { id: crypto.randomUUID(), role: 'owner' as const, email: 'owner@example.test', profile: 'A' }
  const adult = { id: crypto.randomUUID(), role: 'adult' as const, email: 'adult@example.test', profile: 'B' }
  const actor = role === 'owner' ? owner : adult
  const house = crypto.randomUUID()
  const roster: Roster = { members: [owner, adult], pending: [] }
  const tag = () =>
    crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '').slice(0, 11)
  const expires = Date.now() + 3600000
  const session: Session = {
    status: 'active',
    email: actor.email,
    id: actor.id,
    tag: tag(),
    registration: true,
    expires,
    membership: { status: 'member', house, profile: actor.profile, role, hasPlan: true },
  }
  let plan = recordFor({ ...sample, configured: true }, 1)
  plan.settings.home.name = 'Demo household'
  const today = householdToday(plan.settings.home.zone)
  let weeks = calendar(today, plan.settings).weeks.map((w) => snapshot(plan, w, 1))
  let version = 1
  let savedAt = new Date().toISOString()
  let cart: CartSession = { status: 'signed-out' }
  let ended = false
  const json = (data: unknown, status = 200) => Response.json(data, { status })
  const conflict = () => json({ error: 'Check your demo household.' }, 409)
  const denied = () => json({ error: 'This action is unavailable in the demo.' }, 403)
  const finish = () => {
    ended = true
    plan = recordFor(sample, 1)
    weeks = []
    roster.pending = []
    roster.members = []
    cart = { status: 'signed-out' }
  }
  const loaded = () => json({ status: 'loaded', plan, house, version, savedAt })
  return async (path: string, init: RequestInit) => {
    if (Date.now() >= expires && !ended) finish()
    if (path === '/api/auth/session') return json(ended ? { status: 'signed-out' } : session)
    if (ended || new Headers(init.headers).get('X-Meal-Session') !== session.tag)
      return json({ error: 'Start a fresh demo.' }, 401)
    const data = typeof init.body === 'string' ? JSON.parse(init.body) : {}
    if (path === '/api/auth/logout') {
      finish()
      return json({ status: 'signed-out' })
    }
    if (path === '/api/auth/delete') {
      if (
        data.confirm !== 'DELETE' ||
        data.house !== house ||
        data.email !== actor.email ||
        data.scope !== role
      )
        return denied()
      if (role === 'owner' && roster.members.length > 1) return conflict()
      finish()
      return json({ status: 'deleted' })
    }
    if (path === '/api/household/people') {
      if (data.action === 'leave' && role === 'adult' && house === data.house) {
        finish()
        return json({ status: 'left' })
      }
      if (role !== 'owner') return denied()
      const taken = (profile: string) =>
        !Object.hasOwn(plan.settings.home.profiles, profile) ||
        [...roster.members, ...roster.pending].some((m) => m.profile === profile)
      switch (data.action) {
        case 'list':
          break
        case 'link':
          if (taken(data.profile) || data.profile === adult.profile) return conflict()
          owner.profile = data.profile
          if (session.membership?.status === 'member') session.membership.profile = data.profile
          break
        case 'remove':
          if (data.id !== adult.id || roster.members.length !== 2) return conflict()
          roster.members = [owner]
          roster.departed = [adult.profile]
          break
        case 'invite':
          if (
            taken(data.profile) ||
            typeof data.email !== 'string' ||
            !/^[a-z0-9._+-]+@example\.test$/i.test(data.email) ||
            [...roster.members, ...roster.pending].some(
              (m) => m.email.toLowerCase() === data.email.toLowerCase(),
            )
          )
            return conflict()
          if (
            roster.departed?.length &&
            (data.profile !== adult.profile || data.email.toLowerCase() !== adult.email)
          )
            return json({ reason: 'departed', error: 'A former member has a reserved profile.' }, 409)
          roster.pending.push({
            id: crypto.randomUUID(),
            email: data.email,
            profile: data.profile,
            expires: new Date(expires).toISOString(),
          })
          break
        case 'cancel':
          roster.pending = roster.pending.filter((r) => r.id !== data.id)
          break
        case 'resend':
          break
        default:
          return denied()
      }
      return json({ ...roster, delivered: true })
    }
    if (path === '/api/household') {
      if (data.action === 'read')
        return data.known?.house === house && data.known.version === version
          ? json({ status: 'current' })
          : loaded()
      if (data.house !== house) return denied()
      if (data.action === 'watch') return json({ status: data.version === version ? 'current' : 'changed' })
      if (data.version !== version) return conflict()
      if (data.action === 'history')
        return json({ status: 'history', weeks: weeks.slice(data.offset, data.offset + 24) })
      if (data.action === 'check') {
        const { week, food, purchase } = data.item
        const list = { ...plan.shopping[week] }
        if (purchase) list[food] = purchase
        else delete list[food]
        plan = recordFor({ ...plan, shopping: { ...plan.shopping, [week]: list } }, plan.revision + 1)
      } else if (data.action === 'edit' || (data.action === 'save' && role === 'owner')) {
        if (data.restore && role !== 'owner') return denied()
        if (data.restore && roster.departed?.length) return json({ reason: 'departed' }, 422)
        const next = checked(data.plan)
        if (
          roster.departed?.some((profile) => !Object.hasOwn(next.settings.home.profiles, profile)) ||
          [...roster.members, ...roster.pending].some(
            (m) => m.profile && !Object.hasOwn(next.settings.home.profiles, m.profile),
          )
        )
          return json({}, 422)
        const added = parse(historySchema, data.weeks ?? [])
        weeks = data.restore ? added : mergeHistory(weeks, added)
        plan = next
      } else return denied()
      version++
      savedAt = new Date().toISOString()
      return loaded()
    }
    const url = new URL(path, 'https://demo.example.test')
    if (url.pathname === '/api/kroger/status') return json({ configured: true, hosted: true })
    if (url.pathname === '/api/kroger/locations')
      return json({ locations: [{ id: '00000001', name: 'Demo Market', address: 'Sample store' }] })
    if (['/api/kroger/product', '/api/kroger/search'].includes(url.pathname)) {
      const id = url.searchParams.get('id') ?? '0000000000001'
      return json({
        products: [
          {
            id,
            upc: id,
            title: 'Demo grocery',
            pickup: true,
            delivery: true,
            size: '1 lb',
            soldBy: 'unit',
            regular: 399,
            promo: null,
            stock: 'HIGH',
            available: true,
            aisle: '1',
            expires: Date.now() + 300000,
          },
        ],
      })
    }
    switch (path) {
      case '/api/kroger/cart/start':
      case '/api/kroger/cart/another':
        cart = { status: 'connected', intent: tag() }
        break
      case '/api/kroger/cart/disconnect':
        cart = { status: 'signed-out' }
        break
      case '/api/kroger/cart/add':
        if (cart.status !== 'connected' || data.intent !== cart.intent) return conflict()
        cart = { status: 'added' }
        break
      case '/api/kroger/cart/status':
        break
      default:
        return denied()
    }
    return json(cart)
  }
}
