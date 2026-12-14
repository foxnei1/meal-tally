import { cartResult } from './cart-result.ts'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import * as v from 'valibot'
import { authorizeUrl, cartCallback, submitSchema, type CartSession } from './cart-contract.ts'

const endpoint = 'https://fvhjcouahfetnfpxbxxv.supabase.co/functions/v1/kroger-cart'
const root = '/api/kroger/cart/'
const origin = new URL(cartCallback).origin
const random = () => randomBytes(32).toString('base64url')
type Session = CartSession & { expires: number; state?: string; verifier?: string; ticket?: string }
type Relay = { status: string; url?: string; ticket?: string }

export function cartMiddleware(key?: string, send: typeof fetch = fetch) {
  const sessions = new Map<string, Session>()
  function expire(id: string, ttl: number) {
    const expires = Date.now() + ttl
    setTimeout(() => {
      if (sessions.get(id)?.expires === expires) sessions.delete(id)
    }, ttl).unref()
    return expires
  }
  const configured = !!key && /^[a-f0-9]{64}$/.test(key)
  const cookie = (id: string) =>
    'mt_kroger=' + id + '; HttpOnly; SameSite=Lax; Path=' + root + (id ? '' : '; Max-Age=0')
  async function relay(body: unknown): Promise<Relay> {
    const r = await send(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(27000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!r.ok) throw new Error('Cart unavailable')
    return await r.json()
  }
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith(root)) return next()
    const url = new URL(req.url, origin)
    const action = url.pathname.slice(root.length)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
    function json(data: unknown, code = 200) {
      res.statusCode = code
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(data))
    }
    const fail = (error: string, code = 400) => json({ error }, code)
    if (
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
      'http://' + req.headers.host !== origin
    )
      return fail('Use Meal Tally at ' + origin + ' to connect Kroger.', 403)

    for (const [id, s] of sessions) if (s.expires <= Date.now()) sessions.delete(id)
    const id = req.headers.cookie?.match(/(?:^|;\s*)mt_kroger=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1] ?? ''
    const session = sessions.get(id)
    const status = () =>
      json({
        status: session?.status ?? (configured ? 'signed-out' : 'unconfigured'),
        intent: session?.intent,
      })
    if (action === 'callback' && req.method === 'GET') {
      const params = url.searchParams
      if (
        session?.status === 'pending' &&
        session.state &&
        session.verifier &&
        params.getAll('state').length === 1 &&
        params.get('state') === session.state
      ) {
        const verifier = session.verifier
        // Consume the proof before awaiting a remote exchange. A repeated callback
        // cannot exchange the code again or change an established session.
        delete session.state
        delete session.verifier
        const code = params.get('code')
        if (params.has('error'))
          session.status = params.get('error') === 'access_denied' ? 'denied' : 'failed'
        else if (!code || params.getAll('code').length !== 1 || code.length > 2048)
          session.status = 'failed'
        else {
          try {
            const result = await relay({ action: 'exchange', code, verifier })
            if (result.status !== 'connected' || !result.ticket) throw new Error()
            session.ticket = result.ticket
            session.status = 'connected'
            session.expires = expire(id, 4 * 3600000)
            session.intent = random()
          } catch {
            session.status = 'failed'
          }
        }
      }
      res.writeHead(303, { Location: root + 'result' })
      return res.end()
    }
    if (action === 'result' && req.method === 'GET') {
      const result = cartResult(session?.status === 'connected', random())
      res.writeHead(200, result.headers)
      return res.end(result.body)
    }
    if (
      req.headers['x-meal-tally'] !== 'cart' ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
    )
      return fail('Open the cart in Meal Tally.', 403)
    if (action === 'status' && req.method === 'GET') return status()
    if (
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      req.headers['content-type'] !== 'application/json'
    )
      return fail('Use Meal Tally to review your cart.', 403)
    if (!configured) return fail('Cart setup is incomplete on this server.', 503)
    if (session?.status === 'sending') return fail('A request is already in progress.', 409)
    if (action === 'disconnect') {
      sessions.delete(id)
      res.setHeader('Set-Cookie', cookie(''))
      return json({ status: 'signed-out' })
    }
    if (action === 'start') {
      const state = random(),
        verifier = random(),
        newId = random()
      const challenge = createHash('sha256').update(verifier).digest('base64url')
      try {
        const result = await relay({ action: 'start', state, challenge })
        const target = new URL(result.url ?? '')
        if (
          target.origin + target.pathname !== authorizeUrl ||
          target.searchParams.get('redirect_uri') !== cartCallback ||
          target.searchParams.get('state') !== state
        )
          throw new Error()
        sessions.delete(id)
        sessions.set(newId, { status: 'pending', state, verifier, expires: expire(newId, 600000) })
        res.setHeader('Set-Cookie', cookie(newId))
        return json({ url: target.href })
      } catch {
        return fail('Kroger sign-in is unavailable. Check your connection and try again.', 503)
      }
    }
    if (!session?.ticket) return fail('Connect Kroger again before adding items.', 401)
    if (action === 'another' && ['added', 'uncertain'].includes(session.status)) {
      session.status = 'connected'
      session.intent = random()
      return status()
    }
    if (action !== 'add') return fail('Unknown cart request.')
    let body = ''
    try {
      for await (const chunk of req) {
        body += chunk
        if (body.length > 16000) return fail('Cart request is too large.', 413)
      }
    } catch {
      return fail('Could not read the cart.')
    }
    let payload: unknown
    try {
      payload = JSON.parse(body)
    } catch {
      return fail('Invalid cart request.')
    }
    const parsed = v.safeParse(submitSchema, payload)
    if (!parsed.success) return fail('Check selected products and whole quantities.')
    if (
      session.status !== 'connected' ||
      session.intent !== parsed.output.intent ||
      session.expires <= Date.now() ||
      sessions.get(id) !== session
    )
      return fail('This review has changed. Check your Kroger cart before adding items again.', 409)
    session.status = 'sending'
    delete session.intent
    try {
      const result = await relay({ action: 'add', ticket: session.ticket, items: parsed.output.items })
      if (result.ticket) session.ticket = result.ticket
      if (result.status === 'reconnect') {
        sessions.delete(id)
        res.setHeader('Set-Cookie', cookie(''))
        return json({ status: 'signed-out' })
      }
      if (result.status === 'rejected') {
        session.status = 'connected'
        session.intent = random()
        return json({ status: 'connected', intent: session.intent, rejected: true })
      }
      session.status = result.status === 'added' ? 'added' : 'uncertain'
    } catch {
      session.status = 'uncertain'
    }
    return status()
  }
}
