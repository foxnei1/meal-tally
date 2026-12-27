import { hostedCallback } from '../cart-contract'
import { ApiFailure, failed } from '../kroger-api'
import { hostedPricing, pricingInput } from '../kroger'
import { accounts, authApi, session, linkCookie, limited, pendingLink, type Account } from './auth'
import { cartAction, currentCart } from './cart'
import { household, ChangeSignal } from './household'
import { people, membership, deleteAccount } from './membership'
import {
  cookie,
  cookieName,
  expired,
  headers,
  json,
  problem,
  random,
  registration,
  readInput,
  signedOut,
  unavailable,
  type Bindings,
  type State,
} from './http'

const auth = '/api/auth/'
const sync = '/api/household'
const shop = '/api/kroger/'
const cart = shop + 'cart/'
const view = auth + 'session'
const verify = auth + 'callback'
const link = auth + 'link'
const redeem = auth + 'invite'
const roster = '/api/household/people'
function finishLink(id?: string) {
  // Redirect immediately so the browser never mounts the planner on an auth code URL.
  const response = new Response(null, {
    status: 303,
    headers: { ...headers, Location: id ? '/' : '/?signin=retry' },
  })
  if (id) {
    cookie(response, id)
    response.headers.append(
      'Set-Cookie',
      linkCookie + '=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
    )
  }
  return response
}
const logout = auth + 'logout'
const remove = auth + 'delete'
const cartPosts = ['start', 'add', 'disconnect', 'another']
const safePage = (path: string) => path === cart + 'callback' || path === cart + 'result'
const invalid = () => problem('Open Meal Tally to continue.', 403)
function accessDenied(path: string, request: Request, env: Bindings, deletedAccount?: string) {
  if (path === view)
    return json({
      status: 'signed-out',
      deletedAccount,
      ...pendingLink(request),
      registration: registration(env) || undefined,
    })
  return path === logout
    ? registration(env)
      ? json({ status: 'signed-out', registration: true })
      : signedOut()
    : expired()
}

export async function route(request: Request, env: Bindings, send: typeof fetch = fetch) {
  const url = new URL(request.url)
  const path = url.pathname
  const isCart = path.startsWith(cart)
  const isAuth = path.startsWith(auth)
  const page = safePage(path) || path === verify
  const post = isCart
    ? cartPosts.includes(path.slice(cart.length))
    : path === link ||
      path === logout ||
      path === remove ||
      path === sync ||
      path === redeem ||
      path === roster
  if (
    !(isAuth
      ? [view, link, verify, logout, redeem, remove].includes(path)
      : isCart
        ? post || page || path === cart + 'status'
        : [sync, roster, shop + 'status', shop + 'locations', shop + 'search', shop + 'product'].includes(
            path,
          ))
  )
    return problem('Unknown API route.', 404)
  if (request.method !== (post ? 'POST' : 'GET')) return problem('Method unavailable.', 405)
  if (!hostedCallback(env.APP_ORIGIN) || !accounts(env) || !env.SHOPPERS || !env.AUTH_LIMIT)
    return problem('Hosted sign-in needs to be configured.', 503)
  if (url.origin !== env.APP_ORIGIN) return invalid()
  const h = request.headers
  if (
    !page &&
    (h.get('x-meal-tally') !==
      (path === sync || path === roster ? 'household' : isAuth ? 'auth' : isCart ? 'cart' : 'pricing') ||
      (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin') ||
      ((post || h.has('origin')) && h.get('origin') !== url.origin) ||
      (post && h.get('content-type') !== 'application/json'))
  )
    return invalid()
  try {
    if (path === link || path === verify || path === redeem) {
      const ip = h.get('cf-connecting-ip') ?? 'local'
      if (!(await env.AUTH_LIMIT.limit({ key: ip })).success)
        return path === verify ? finishLink() : limited('requests', 60)
      if (path === link) return await authApi(env, send).requestLink(request)
    }
    const value = h
      .get('cookie')
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1)
    const id = path === verify || path === redeem ? random() : value
    if (!id || !/^[\w-]{43}$/.test(id)) return accessDenied(path, request, env)
    const stub = env.SHOPPERS.get(env.SHOPPERS.idFromName(id))
    const result = await stub.fetch(request)
    if (path === verify) return finishLink(result.ok ? id : undefined)
    if (path === redeem && result.ok) {
      const response = cookie(new Response(result.body, result), id)
      response.headers.append(
        'Set-Cookie',
        linkCookie + '=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0',
      )
      return response
    }
    if ((path === logout || path === remove) && result.ok) {
      const response = new Response(result.body, result)
      return cookie(response)
    }
    return result
  } catch {
    return path === verify ? finishLink() : unavailable()
  }
}

export default { fetch: (request: Request, env: Bindings) => route(request, env) }

// One object per successful browser login. All operations are private to its
// binding. Only the outer Worker may issue an opaque session cookie.
export class ShopperSession {
  private signals = new ChangeSignal()
  private readonly ctx: State
  private readonly env: Bindings
  constructor(ctx: State, env: Bindings) {
    this.ctx = ctx
    this.env = env
  }

  private async clear() {
    await this.ctx.storage.deleteAll()
    await this.ctx.storage.deleteAlarm()
  }
  private async schedule(account: Account) {
    const connection = await currentCart(this.ctx.storage)
    await this.ctx.storage.setAlarm(Math.min(account.until, connection?.until ?? Infinity))
  }
  async alarm() {
    const account = await this.ctx.storage.get<Account>('account')
    if (!account || account.until <= Date.now()) return this.clear()
    await this.schedule(account)
  }
  async fetch(request: Request) {
    const url = new URL(request.url)
    if (url.origin === 'https://internal.invalid') return this.signals.handle(url)
    return this.handle(request, fetch)
  }

  async handle(request: Request, send: typeof fetch) {
    const url = new URL(request.url)
    const path = url.pathname
    const env = this.env
    const storage = this.ctx.storage
    const authClient = authApi(env, send)
    try {
      if (path === verify || path === redeem) {
        const result = await (path === verify ? authClient.signIn(request) : authClient.redeem(request))
        if (result instanceof Response) return result
        if (env.HOUSEHOLD_ACCESS_TOKEN) {
          result.membership = await membership(env, send, result)
          if (!result.membership) return expired()
        }
        await storage.put('account', result)
        await this.schedule(result)
        return session(result, env)
      }
      const validated = await this.ctx.blockConcurrencyWhile(async () => {
        try {
          const existing = await storage.get<Account>('account')
          if (!existing) {
            // A lost success response also loses the cookie-clearing header.
            // The old cookie can only recover the cleanup notice, never a login.
            const deleted = path === view ? await storage.get<string>('deleted') : undefined
            return accessDenied(path, request, env, deleted)
          }
          if (path !== view && !safePage(path) && request.headers.get('X-Meal-Session') !== existing.tag)
            return expired()
          if (path === logout) {
            await this.clear()
            await authClient.revoke(existing)
            return registration(env) ? json({ status: 'signed-out', registration: true }) : signedOut()
          }
          let current = await authClient.validate(existing)
          // Auth may have rotated the refresh token. Persist it before any
          // further network call, including a membership check that can fail.
          if (current && current !== existing) await storage.put('account', current)
          if (
            current &&
            env.HOUSEHOLD_ACCESS_TOKEN &&
            (registration(env) ||
              current.invited ||
              current.membership?.status !== 'member' ||
              current.membership.role !== 'owner' ||
              path === view ||
              path === roster)
          ) {
            const access = await membership(env, send, current)
            if (!access) current = undefined
            else if (JSON.stringify(current.membership) !== JSON.stringify(access)) {
              current = { ...current, membership: access }
              await storage.put('account', current)
            }
          }
          if (!current) {
            await this.clear()
            return accessDenied(path, request, env)
          }
          if (path === remove) {
            const result = await deleteAccount(request, env, current, send)
            if (result.ok) {
              await this.clear()
              await storage.setAlarm(current.until)
              await storage.put('deleted', current.id)
            }
            return result
          }
          return current
        } catch {
          return unavailable()
        }
      })
      if (validated instanceof Response) return validated
      if (path === view) return session(validated, env)
      if (path === roster) {
        const result = await people(request, env, validated, send)
        if (result !== 'left') return result
        // A confirmed departure ends this session in the same request.
        // No second browser round trip is required to hide the old plan.
        await this.ctx.blockConcurrencyWhile(() => this.clear())
        await authClient.revoke(validated)
        return cookie(json({ status: 'left' }))
      }
      if (validated.membership && validated.membership.status !== 'member')
        return problem('Choose a household first.', 403)
      if (path === sync) return await household(request, env, validated, send)
      if (path.startsWith(cart)) {
        const body = path === cart + 'add' ? await readInput(request, 16000) : undefined
        // Serialize cart operations without holding the session lock for price lookups.
        return await this.ctx.blockConcurrencyWhile(async () => {
          try {
            const live = await storage.get<Account>('account')
            if (!live || live.until <= Date.now() || live.tag !== validated.tag) return expired()
            const response = await cartAction(url, body, env, storage, send)
            await this.schedule(live)
            return response
          } catch {
            return unavailable()
          }
        })
      }
      if (!env.KROGER_PROXY_TOKEN)
        return path === shop + 'status'
          ? json({ configured: false, hosted: true })
          : problem('Pricing is unavailable.', 503)
      const run = hostedPricing(env.KROGER_PROXY_TOKEN, send)
      return json(await run(pricingInput(url)))
    } catch (error) {
      if (error instanceof ApiFailure) return problem(error.message, error.status)
      return problem(failed, 502)
    }
  }
}
