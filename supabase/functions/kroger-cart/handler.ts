import { Buffer } from 'node:buffer'
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  authorizeUrl,
  cartCallback,
  cartScope,
  hostedCallback,
  parseCommand,
  parseCredentials,
} from '../../../web/server/cart-contract.ts'

type Config = {
  KROGER_CLIENT_ID?: string
  KROGER_CLIENT_SECRET?: string
  KROGER_CART_TOKEN_SHA256?: string
  KROGER_HOSTED_ORIGIN?: string
}
const reply = (status: string, fields: Record<string, string> = {}, code = 200) =>
  Response.json({ status, ...fields }, { status: code, headers: { 'cache-control': 'no-store' } })
type Session = { access: string; refresh?: string; expires: number; until: number }

// Only this function can read a customer token. Both servers receive
// opaque, expiring tickets. They never send them to the browser.
export function cartEndpoint(config: Config, send: typeof fetch = fetch) {
  const client = config.KROGER_CLIENT_ID?.trim()
  const secret = config.KROGER_CLIENT_SECRET?.trim()
  const expected = config.KROGER_CART_TOKEN_SHA256?.trim() ?? ''
  const key = createHash('sha256').update('meal-tally/kroger-cart/v1\0' + secret).digest()
  function seal(session: Session) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(session), 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')
  }
  function open(ticket: string): Session {
    const bytes = Buffer.from(ticket, 'base64url')
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
    cipher.setAuthTag(bytes.subarray(12, 28))
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString())
  }
  async function token(params: Record<string, string>, previous?: Session): Promise<Session> {
    const r = await send('https://api.kroger.com/v1/connect/oauth2/token', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Basic ' + Buffer.from(client + ':' + secret).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams(params),
    })
    if (!r.ok) throw new Error('Token unavailable')
    const info = parseCredentials(await r.json())
    if (info.scope && !info.scope.split(' ').includes(cartScope)) throw new Error('Cart permission missing')
    return {
      access: info.access_token,
      refresh: info.refresh_token || previous?.refresh,
      expires: Date.now() + info.expires_in * 1000,
      until: previous?.until ?? Date.now() + 4 * 3600000,
    }
  }
  return async (request: Request): Promise<Response> => {
    const bearer = request.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
    if (
      !bearer || !/^[0-9a-f]{64}$/.test(expected) ||
      !timingSafeEqual(Buffer.from(expected, 'hex'), createHash('sha256').update(bearer).digest())
    ) {
      return reply('unauthorized', {}, 401)
    }
    if (!client || !secret) return reply('unconfigured', {}, 503)
    if (request.method !== 'POST' || request.headers.get('content-type') !== 'application/json') {
      return reply('invalid', {}, 400)
    }
    if (Number(request.headers.get('content-length')) > 32768) return reply('invalid', {}, 413)
    const parsed = parseCommand(await request.json().catch(() => null))
    if (!parsed.success) return reply('invalid', {}, 400)
    const input = parsed.output
    // A caller selects a registered channel only. Never accept a caller-supplied URL.
    const callback = input.action !== 'add' && input.hosted
      ? hostedCallback(config.KROGER_HOSTED_ORIGIN, input.hosted === 'android')
      : cartCallback
    if (!callback) return reply('unconfigured', {}, 503)
    if (input.action === 'start') {
      const url = new URL(authorizeUrl)
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: client,
        scope: cartScope,
        redirect_uri: callback,
        state: input.state,
        code_challenge: input.challenge,
        code_challenge_method: 'S256',
      }).toString()
      return reply('pending', { url: url.href })
    }
    let session: Session
    try {
      if (input.action === 'exchange') {
        session = await token({
          grant_type: 'authorization_code',
          code: input.code,
          redirect_uri: callback,
          code_verifier: input.verifier,
        })
        return reply('connected', { ticket: seal(session) })
      }
      session = open(input.ticket)
      if (session.until <= Date.now()) return reply('reconnect')
      if (session.expires <= Date.now() + 30000) {
        if (!session.refresh) return reply('reconnect')
        session = await token({ grant_type: 'refresh_token', refresh_token: session.refresh }, session)
      }
    } catch {
      return reply('reconnect')
    }
    // Never replay a cart write, even on a timeout or upstream 5xx.
    try {
      const r = await send('https://api.kroger.com/v1/cart/add', {
        method: 'PUT',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: 'Bearer ' + session.access,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ items: input.items }),
      })
      if (r.status === 401 || r.status === 403) return reply('reconnect')
      const result = r.status === 204
        ? 'added'
        : r.status === 400 || r.status === 429
        ? 'rejected'
        : 'uncertain'
      return reply(result, { ticket: seal(session) })
    } catch {
      return reply('uncertain')
    }
  }
}
