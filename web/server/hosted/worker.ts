import { hostedCallback } from '../cart-contract'
import { reviewEnabled, unlockReview } from './review'
import { ApiFailure, failed } from '../kroger-api'
import { hostedPricing, pricingInput } from '../kroger'
import { installer, installerPath, releasePath, releaseDetails } from './installer'
import { accounts, authApi, session, linkCookie, limited, pendingLink, downloadReturn, type Account } from './auth'
import { cartAction, cartPage, currentCart, finishCart } from './cart'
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
const androidHelp = auth + 'android-help'
const verifies = (path: string) => path === verify || path === auth + 'android'
const link = auth + 'link'
const redeem = auth + 'invite'
const roster = '/api/household/people'
function finishLink(request: Request, id?: string) {
  const download = new URL(request.url).pathname === verify && downloadReturn(request)
  // An explicit empty fragment stops browsers inheriting a provider's fragment on redirect.
  const response = new Response(null, {
    status: 303,
    headers: { ...headers, Location: (download ? '/android' : '/') + (id ? '#' : '?signin=retry#') },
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
const cartReturn = (path: string) => path === cart + 'callback' || path === cart + 'android'
const safePage = (path: string) => cartReturn(path) || path === cart + 'result'
const invalid = () => problem('Open Meal Tally to continue.', 403)
function accessDenied(path: string, request: Request, env: Bindings, deletedAccount?: string) {
  if (cartReturn(path)) return finishCart()
  if (path === cart + 'result') return cartPage(false)
  if (path === view)
    return json({
      status: 'signed-out',
      review: reviewEnabled(env) || undefined,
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
  if (path === '/api/review') return unlockReview(request, env)
  const isCart = path.startsWith(cart)
  const isAuth = path.startsWith(auth)
  const isInstaller = path === installerPath || path === releasePath
  const page = safePage(path) || verifies(path)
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
      ? [view, link, verify, auth + 'android', androidHelp, logout, redeem, remove].includes(path)
      : isCart
        ? post || page || path === cart + 'status'
        : [sync, roster, installerPath, releasePath, shop + 'status', shop + 'locations', shop + 'search', shop + 'product'].includes(
            path,
          ))
  )
    return problem('Unknown API route.', 404)
  if (request.method !== (post ? 'POST' : 'GET')) return problem('Method unavailable.', 405)
  const host = hostedCallback(env.APP_ORIGIN)
  if (host && url.origin !== env.APP_ORIGIN) return invalid()
  const h = request.headers
  // A browser fallback has no access to the originating WebView's cookie jar.
  if (path.endsWith('/android') && h.get('x-meal-tally') !== (isCart ? 'cart' : 'auth'))
    return new Response(null, { status: 303, headers: { ...headers, Location: androidHelp + '#' } })
  if (path === androidHelp)
    return new Response(
      'Enable supported links for Meal Tally in Android settings, then start again in the app.',
      { headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } },
    )
  if (!host || !accounts(env) || !env.SHOPPERS || !env.AUTH_LIMIT) {
    // Discard browser callback credentials even during a partial deployment.
    if (verifies(path)) return finishLink(request)
    if (cartReturn(path)) return finishCart()
    return problem('Hosted sign-in needs to be configured.', 503)
  }
  const purpose = isInstaller
    ? 'android'
    : path === sync || path === roster
      ? 'household'
      : isAuth
        ? 'auth'
        : isCart
          ? 'cart'
          : 'pricing'
  if (
    !page &&
    (h.get('x-meal-tally') !== purpose ||
      (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin') ||
      ((post || h.has('origin')) && h.get('origin') !== url.origin) ||
      (post && h.get('content-type') !== 'application/json'))
  )
    return invalid()
  try {
    if (path === link || verifies(path) || path === redeem) {
      const ip = h.get('cf-connecting-ip') ?? 'local'
      if (!(await env.AUTH_LIMIT.limit({ key: ip })).success)
        return verifies(path) ? finishLink(request) : limited('requests', 60)
      if (path === link) return await authApi(env, send).requestLink(request)
    }
    const value = h
      .get('cookie')
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1)
    const id = verifies(path) || path === redeem ? random() : value
    if (!id || !/^[\w-]{43}$/.test(id)) return accessDenied(path, request, env)
    const stub = env.SHOPPERS.get(env.SHOPPERS.idFromName(id))
    const result = await stub.fetch(request)
    if (verifies(path)) return finishLink(request, result.ok ? id : undefined)
    if (cartReturn(path) && result.status !== 303) return finishCart()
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
    if (cartReturn(path)) return finishCart()
    return verifies(path) ? finishLink(request) : unavailable()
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
      if (verifies(path) || path === redeem) {
        const result = await (verifies(path) ? authClient.signIn(request) : authClient.redeem(request))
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
      if (path === releasePath) return releaseDetails()
      if (path === installerPath) return await installer(env)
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
        const body = path === cart + 'add' || path === cart + 'start' ? await readInput(request, 16000) : undefined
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
