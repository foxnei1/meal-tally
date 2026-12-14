import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { describe, it, expect, vi } from 'vitest'
import { pricingEndpoint } from '../../supabase/functions/kroger-pricing/handler'
import { krogerMiddleware } from './kroger'

const token = 'a'.repeat(64)
const digest = createHash('sha256').update(token).digest('hex')
const env = {
  KROGER_CLIENT_ID: 'test-id',
  KROGER_CLIENT_SECRET: 'test-secret',
  KROGER_PROXY_TOKEN_SHA256: digest,
}
const endpoint = 'https://fvhjcouahfetnfpxbxxv.supabase.co/functions/v1/kroger-pricing'
const request = (body: string, key = token) =>
  new Request(endpoint, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body,
  })

describe('private Kroger pricing function', () => {
  it('requires pricing authorization before parsing or calling Kroger', async () => {
    const send = vi.fn<typeof fetch>()
    const run = pricingEndpoint(env, send)
    for (const req of [
      new Request(endpoint),
      request('{', 'b'.repeat(64)),
      request('', 'sb_publishable_example'),
    ]) {
      const res = await run(req)
      expect(res.status).toBe(401)
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(res.headers.has('access-control-allow-origin')).toBe(false)
    }
    for (const missing of [undefined, '', 'invalid']) {
      const unconfigured = pricingEndpoint({ ...env, KROGER_PROXY_TOKEN_SHA256: missing }, send)
      expect((await unconfigured(request('{"action":"status"}'))).status).toBe(401)
    }
    expect((await run(request('x'.repeat(2049)))).status).toBe(413)
    for (const value of [
      'invalid',
      '{"action":"search","term":"rice"}',
      '{"action":"status","url":"other"}',
      '{"action":"locations","zip":"x"}',
    ]) {
      expect((await run(request(value))).status).toBe(400)
    }
    expect(send).not.toHaveBeenCalled()
  })
  it('passes only approved operations between the local server, the function and Kroger', async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'upstream-only', expires_in: 1800 }))
      .mockResolvedValueOnce(
        Response.json({
          data: [
            { locationId: '01234567', name: 'Market', address: { city: 'Houston' }, private: 'omit me' },
          ],
        }),
      )
      .mockResolvedValueOnce(new Response('private error body', { status: 429 }))
    const run = pricingEndpoint(env, send)
    const relay = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe(endpoint)
      expect(init?.redirect).toBe('error')
      const req = new Request(url, init)
      expect(req.headers.get('authorization')).toBe('Bearer ' + token)
      expect(req.headers.has('cookie')).toBe(false)
      return run(req)
    })
    const handle = krogerMiddleware({ KROGER_PROXY_TOKEN: token }, relay)
    const server = createServer((req, res) => void handle(req, res, () => res.end()))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Server failed')
      const call = (path: string) =>
        fetch('http://127.0.0.1:' + address.port + '/api/kroger/' + path, {
          headers: { 'X-Meal-Tally': 'pricing', Cookie: 'unrelated=abc' },
        })
      expect((await call('locations?zip=902')).status).toBe(400)
      expect((await call('status?extra=true')).status).toBe(400)
      expect(relay).not.toHaveBeenCalled()
      expect(await (await call('status')).json()).toEqual({ configured: true, hosted: true })
      expect(send).not.toHaveBeenCalled()
      const data = await (await call('locations?zip=77001')).json()
      expect(data).toEqual({ locations: [{ id: '01234567', name: 'Market', address: 'Houston' }] })
      const limited = await call('locations?zip=77001')
      expect(limited.status).toBe(429)
      expect(await limited.text()).not.toContain('private')
      relay.mockResolvedValueOnce(new Response('unfiltered upstream error', { status: 401 }))
      const rejected = await call('status')
      expect(rejected.status).toBe(503)
      expect(await rejected.text()).not.toContain('unfiltered')
      expect(send).toHaveBeenCalledTimes(3)
    } finally {
      server.close()
    }
  })
})
