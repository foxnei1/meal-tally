import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { describe, it, expect, vi } from 'vitest'
import { cartEndpoint } from '../../supabase/functions/kroger-cart/handler'
import { cartMiddleware } from './cart'
import { cartCallback, cartScope, authorizeUrl } from './cart-contract'

const key = 'e'.repeat(64)
const env = {
  KROGER_CART_TOKEN_SHA256: createHash('sha256').update(key).digest('hex'),
  KROGER_CLIENT_ID: 'test-cart',
  KROGER_CLIENT_SECRET: 'example-secret',
}
const items = [{ upc: '0001111041700', quantity: 2, modality: 'PICKUP' }]
const relayUrl = 'https://fvhjcouahfetnfpxbxxv.supabase.co/functions/v1/kroger-cart'

async function pilot(vendor: typeof fetch) {
  const edge = cartEndpoint(env, vendor)
  const relay = vi.fn<typeof fetch>(async (url, init) => {
    expect(url).toBe(relayUrl)
    expect(init?.redirect).toBe('error')
    const res = await edge(new Request(url, init))
    expect(await res.clone().text()).not.toMatch(/example-secret|private-access|private-refresh/)
    return res
  })
  const handle = cartMiddleware(key, relay)
  const server = createServer((req, res) => void handle(req, res, () => res.end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error()
  const port = addr.port
  let cookie = ''
  const { host, origin } = new URL(cartCallback)
  function call(path: string, data?: unknown, headers: Record<string, string> = {}) {
    return new Promise<{ status: number; body: string; result: Record<string, string> }>(
      (resolve, reject) => {
        const r = request(
          {
            hostname: '127.0.0.1',
            port,
            method: data ? 'POST' : 'GET',
            path: '/api/kroger/cart/' + path,
            headers: {
              Host: host,
              Origin: origin,
              Cookie: cookie,
              'X-Meal-Tally': 'cart',
              'Content-Type': 'application/json',
              ...headers,
            },
          },
          (res) => {
            const set = res.headers['set-cookie']?.[0]
            if (set) {
              expect(set).toMatch(/HttpOnly; SameSite=Lax/)
              cookie = set.split(';')[0]
            }
            let body = ''
            res.on('data', (chunk) => (body += chunk))
            res.on('end', () => {
              expect(body).not.toMatch(/test-secret|private-access|private-refresh|ticket|example-secret/)
              resolve({
                status: res.statusCode!,
                body,
                result: body.startsWith('{') ? JSON.parse(body) : {},
              })
            })
          },
        )
        r.on('error', reject)
        r.end(data ? JSON.stringify(data) : undefined)
      },
    )
  }
  return { call, relay, close: () => server.close() }
}

describe('Kroger cart authorization and submission', () => {
  it('keeps the pricing key separate and rejects unknown requests before contacting Kroger', async () => {
    const send = vi.fn<typeof fetch>()
    const edge = cartEndpoint(env, send)
    for (const [token, code] of [
      ['a'.repeat(64), 401],
      [key, 400],
    ] as const) {
      const r = await edge(
        new Request(relayUrl, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'add', items }),
        }),
      )
      expect(r.status).toBe(code)
    }
    expect(send).not.toHaveBeenCalled()
  })
  it('binds state, proof and callback to a browser, then accepts exactly one reviewed request', async () => {
    let challenge = ''
    const vendor = vi.fn<typeof fetch>(async (url, init) => {
      const h = new Headers(init?.headers)
      if (String(url).endsWith('/token')) {
        const params = new URLSearchParams(String(init?.body))
        expect(h.get('authorization')).toBe(
          'Basic ' + Buffer.from('test-cart:example-secret').toString('base64'),
        )
        expect(params.get('redirect_uri')).toBe(cartCallback)
        expect(params.get('code')).toBe('approved')
        expect(createHash('sha256').update(params.get('code_verifier')!).digest('base64url')).toBe(
          challenge,
        )
        return Response.json({
          access_token: 'private-access',
          refresh_token: 'private-refresh',
          expires_in: 1800,
          scope: cartScope,
        })
      }
      expect(url).toBe('https://api.kroger.com/v1/cart/add')
      expect(h.get('authorization')).toBe('Bearer private-access')
      expect(init?.method).toBe('PUT')
      expect(JSON.parse(String(init?.body))).toEqual({ items })
      return new Response(null, { status: 204 })
    })
    const { call, close } = await pilot(vendor)
    try {
      expect((await call('start', {}, { Origin: 'https://other.example' })).status).toBe(403)
      expect((await call('add', { items })).status).toBe(401)
      const url = new URL((await call('start', {})).result.url)
      expect(url.origin + url.pathname).toBe(authorizeUrl)
      expect(url.searchParams.get('scope')).toBe('cart.basic:write')
      expect(url.searchParams.get('code_challenge_method')).toBe('S256')
      challenge = url.searchParams.get('code_challenge')!
      const cb = 'callback?code=approved&state=' + url.searchParams.get('state')
      await call(cb, undefined, { Cookie: '' })
      await call(cb + 'broken')
      expect(vendor).not.toHaveBeenCalled()
      expect((await call(cb)).status).toBe(303)
      await call(cb)
      const { intent, status } = (await call('status')).result
      expect(status).toBe('connected')
      expect(vendor).toHaveBeenCalledTimes(1)
      for (const bad of [
        [],
        [...items, ...items],
        [{ ...items[0], upc: 'abc' }],
        [{ ...items[0], quantity: 1.2 }],
        [{ ...items[0], quantity: 0 }],
        [{ ...items[0], modality: 'INSTORE' }],
      ]) {
        expect((await call('add', { items: bad, intent })).status).toBe(400)
      }
      const result = await Promise.all([call('add', { items, intent }), call('add', { items, intent })])
      expect(result.filter((x) => x.result.status === 'added')).toHaveLength(1)
      expect((await call('add', { items, intent })).status).toBe(409)
      expect(vendor).toHaveBeenCalledTimes(2)
      expect((await call('disconnect', {})).result.status).toBe('signed-out')
      expect((await call('add', { items, intent })).status).toBe(401)
    } finally {
      close()
    }
  })
  it('handles denial, refreshes expired authorization and never retries an uncertain cart write', async () => {
    const vendor = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ access_token: 'private-access', refresh_token: 'private-refresh', expires_in: 5 }),
      )
      .mockResolvedValueOnce(Response.json({ access_token: 'private-access-2', expires_in: 1800 }))
      .mockRejectedValueOnce(new Error('Network error'))
    const { call, close } = await pilot(vendor)
    try {
      const state = async () => new URL((await call('start', {})).result.url).searchParams.get('state')
      await call('callback?error=access_denied&state=' + (await state()))
      expect((await call('status')).result.status).toBe('denied')
      expect(vendor).not.toHaveBeenCalled()
      await call('callback?code=approved&state=' + (await state()))
      const intent = (await call('status')).result.intent
      expect((await call('add', { items, intent })).result.status).toBe('uncertain')
      expect((await call('add', { items, intent })).status).toBe(409)
      expect(vendor).toHaveBeenCalledTimes(3)
      expect(String(vendor.mock.calls[1][1]?.body)).toContain('grant_type=refresh_token')
      expect((await call('another', {})).result.intent).not.toBe(intent)
    } finally {
      close()
    }
  })
})
