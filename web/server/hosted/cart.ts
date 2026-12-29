import { cartResult } from '../cart-result'
import { createHash } from 'node:crypto'
import * as v from 'valibot'
import { authorizeUrl, hostedCallback, cartScope, submitSchema, type CartSession } from '../cart-contract'
import { headers, json, problem, project, random, type Bindings, type State } from './http'

type Cart = CartSession & { android?: boolean; until: number; ticket?: string; state?: string; verifier?: string }
type Relay = { status: string; url?: string; ticket?: string }
const root = '/api/kroger/cart/'

export function finishCart() {
  return new Response(null, { status: 303, headers: { ...headers, Location: root + 'result#' } })
}

export function cartPage(connected: boolean) {
  const result = cartResult(connected, random())
  return new Response(result.body, { headers: { ...headers, ...result.headers } })
}

export async function currentCart(storage: State['storage']) {
  const cart = await storage.get<Cart>('cart')
  if (cart && cart.until <= Date.now()) {
    await storage.delete('cart')
    return
  }
  return cart
}

// Called inside the shopper's serialized cart operation. Commit single-use state
// before making the external request, so an interrupted operation cannot replay.
export async function cartAction(
  url: URL,
  input: unknown,
  env: Bindings,
  storage: State['storage'],
  send: typeof fetch,
) {
  const action = url.pathname.slice(root.length)
  const cart = await currentCart(storage)
  const configured = /^[a-f0-9]{64}$/.test(env.KROGER_CART_TOKEN ?? '')
  const status = (c?: Cart) =>
    json({ status: c?.status ?? (configured ? 'signed-out' : 'unconfigured'), intent: c?.intent })
  async function relay(body: unknown): Promise<Relay> {
    const response = await send(project + '/functions/v1/kroger-cart', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(26000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.KROGER_CART_TOKEN },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error('Cart unavailable')
    return response.json()
  }
  if (action === 'status') return status(cart)
  if (action === 'disconnect') {
    await storage.delete('cart')
    return json({ status: 'signed-out' })
  }
  if (action === 'result') return cartPage(cart?.status === 'connected')
  if (!configured) return problem('Cart access is unavailable.', 503)
  if (action === 'callback' || action === 'android') {
    const p = url.searchParams
    if (
      cart?.status === 'pending' &&
      !!cart.android === (action === 'android') &&
      cart.state &&
      cart.verifier &&
      p.getAll('state').length === 1 &&
      p.get('state') === cart.state
    ) {
      const code = p.get('code')
      const failed: Cart = {
        status: p.get('error') === 'access_denied' ? 'denied' : 'failed',
        until: cart.until,
      }
      await storage.put('cart', failed)
      if (!p.has('error') && code && code.length <= 2048 && p.getAll('code').length === 1) {
        try {
          const result = await relay({
            action: 'exchange', hosted: cart.android ? 'android' : true, code, verifier: cart.verifier,
          })
          if (result.status === 'connected' && result.ticket) {
            await storage.put<Cart>('cart', {
              status: 'connected',
              intent: random(),
              ticket: result.ticket,
              until: Date.now() + 4 * 3600000,
            })
          }
        } catch {
          /* The consumed proof remains invalid. */
        }
      }
    }
    return finishCart()
  }
  if (action === 'start') {
    if (cart?.ticket) return problem('Check the current cart before starting another connection.', 409)
    const android = v.is(v.strictObject({ android: v.literal(true) }), input)
    const callback = hostedCallback(env.APP_ORIGIN, android)
    const state = random(),
      verifier = random()
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    try {
      const result = await relay({ action: 'start', hosted: android ? 'android' : true, challenge, state })
      const target = new URL(result.url ?? '')
      const params = target.searchParams
      if (
        target.origin + target.pathname !== authorizeUrl ||
        target.username ||
        target.password ||
        target.hash ||
        new Set(params.keys()).size !== [...params].length ||
        params.get('redirect_uri') !== callback ||
        params.get('state') !== state ||
        params.get('scope') !== cartScope ||
        params.get('code_challenge') !== challenge ||
        params.get('code_challenge_method') !== 'S256' ||
        params.get('response_type') !== 'code'
      )
        throw new Error()
      await storage.put<Cart>('cart', { status: 'pending', android, state, verifier, until: Date.now() + 600000 })
      return json({ url: target.href })
    } catch {
      return problem('Kroger sign-in is unavailable. Try again later.', 503)
    }
  }
  if (!cart?.ticket) return problem('Connect Kroger again.', 409)
  if (action === 'another' && (cart.status === 'added' || cart.status === 'uncertain')) {
    cart.status = 'connected'
    cart.intent = random()
    await storage.put('cart', cart)
    return status(cart)
  }
  if (action !== 'add') return problem('Unknown cart action.')
  const parsed = v.safeParse(submitSchema, input)
  if (!parsed.success) return problem('Check products and quantities.')
  if (cart.status !== 'connected' || cart.intent !== parsed.output.intent)
    return problem('Check your Kroger cart before sending again.', 409)
  delete cart.intent
  cart.status = 'uncertain'
  await storage.put('cart', cart)
  let result: Relay
  try {
    result = await relay({ action: 'add', ticket: cart.ticket, items: parsed.output.items })
  } catch {
    return status(cart)
  }
  if (result.status === 'reconnect') {
    await storage.delete('cart')
    return status()
  }
  if (result.ticket) cart.ticket = result.ticket
  if (result.status === 'added') cart.status = 'added'
  if (result.status === 'rejected') {
    cart.status = 'connected'
    cart.intent = random()
  }
  await storage.put('cart', cart)
  return result.status === 'rejected'
    ? json({ status: cart.status, intent: cart.intent, rejected: true })
    : status(cart)
}
