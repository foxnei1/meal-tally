import { describe, it, expect, vi } from 'vitest'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { krogerMiddleware } from './kroger'
import { krogerService } from './kroger-api'
const credentials = { KROGER_CLIENT_ID: 'example-id', KROGER_CLIENT_SECRET: 'test-only' }
const store = '01400376',
  id = '0001111041700'
const auth = () => Response.json({ access_token: 'temporary-token', expires_in: 1800 })
const args = { action: 'search', method: 'instore', store, term: 'Chicken breast' }
const purchase = {
  productId: id,
  upc: id,
  description: 'Chicken breast',
  aisleLocations: [{ number: '9' }],
  items: [
    {
      soldBy: 'unit',
      size: '2 lb',
      price: { regular: 7.49, promo: 6.29 },
      inventory: { stockLevel: 'LOW' },
      fulfillment: { instore: true, curbside: true, delivery: false },
    },
  ],
}
describe('Kroger server', () => {
  it('requires credentials, validates arguments before sending and keeps credentials on the server', async () => {
    const send = vi.fn<typeof fetch>()
    const api = krogerService({}, send)
    expect(await api({ action: 'status' })).toEqual({ configured: false })
    await expect(api(args)).rejects.toMatchObject({ status: 503 })
    for (const input of [
      { ...args, store: '100' },
      { ...args, term: 'one two three four five six seven eight nine' },
      { ...args, method: 'unknown' },
      { action: 'locations', zip: 'abcde' },
      { action: 'product', store, method: 'instore', id: 'invalid' },
      { ...args, other: 'unexpected' },
    ])
      await expect(api(input)).rejects.toMatchObject({ status: 400 })
    expect(send).not.toHaveBeenCalled()
  })
  it('shares one token across concurrent lookups and translates public store and product responses', async () => {
    const send = vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url))
      const h = new Headers(init?.headers)
      expect(u.origin).toBe('https://api.kroger.com')
      if (u.pathname === '/v1/connect/oauth2/token') {
        expect(h.get('authorization')).toBe(
          'Basic ' + Buffer.from('example-id:test-only').toString('base64'),
        )
        expect(String(init?.body)).toBe('grant_type=client_credentials&scope=product.compact')
        return auth()
      }
      expect(h.get('authorization')).toBe('Bearer temporary-token')
      if (u.pathname === '/v1/locations') {
        expect(u.searchParams.get('filter.zipCode.near')).toBe('45039')
        return Response.json({
          data: [
            {
              locationId: store,
              name: 'Sample store',
              address: { addressLine1: 'Example St', city: 'Landen', state: 'OH', zipCode: '45039' },
            },
          ],
        })
      }
      expect(u.searchParams.get('filter.locationId')).toBe(store)
      if (u.pathname === '/v1/products') {
        expect(u.searchParams.get('filter.term')).toBe(args.term)
        expect(u.searchParams.get('filter.fulfillment')).toBe('ais')
        return Response.json({ data: [purchase] }, { headers: { 'cache-control': 'max-age=30' } })
      }
      expect(u.pathname).toBe('/v1/products/' + id)
      return Response.json({ data: purchase })
    })
    const run = krogerService(credentials, send)
    const [stores, list, detail] = await Promise.all([
      run({ action: 'locations', zip: '45039' }),
      run(args),
      run({ action: 'product', id, store, method: 'delivery' }),
    ])
    expect(send).toHaveBeenCalledTimes(4)
    expect(stores).toEqual({
      locations: [{ id: store, name: 'Sample store', address: 'Example St, Landen, OH, 45039' }],
    })
    expect(list).toMatchObject({
      products: [
        {
          id,
          upc: id,
          pickup: true,
          delivery: false,
          stock: 'LOW',
          available: true,
          regular: 749,
          promo: 629,
          aisle: '9',
        },
      ],
    })
    expect(list.products?.[0].expires).toBeLessThanOrEqual(Date.now() + 30000)
    expect(detail).toMatchObject({ products: [{ id, available: false }] })
  })
  it('retries an expired token once and never forwards vendor error text or national prices', async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(
        Response.json({
          data: [
            { ...purchase, items: [{ nationalPrice: { regular: 25 } }] },
            { ...purchase, items: [{ price: { regular: 0, promo: 0 } }] },
          ],
        }),
      )
      .mockResolvedValueOnce(new Response('sensitive details', { status: 429 }))
    const run = krogerService(credentials, send)
    const list = await run(args)
    expect(list.products?.map((p) => p.regular)).toEqual([null, null])
    expect(send).toHaveBeenCalledTimes(4)
    await expect(run(args)).rejects.toMatchObject({
      status: 429,
      message: expect.not.stringContaining('sensitive details'),
    })
  })
  it('serves local same-origin reads without returning tokens or secrets', async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(auth())
      .mockResolvedValueOnce(Response.json({ data: [purchase] }))
    const handle = krogerMiddleware(credentials, send)
    const server = createServer((req, res) => void handle(req, res, () => res.end()))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Server failed')
      const url =
        'http://127.0.0.1:' +
        address.port +
        '/api/kroger/search?term=chicken&store=' +
        store +
        '&method=instore'
      const headers = { 'X-Meal-Tally': 'pricing' }
      expect((await fetch(url)).status).toBe(403)
      expect((await fetch(url, { headers: { ...headers, Origin: 'https://example.org' } })).status).toBe(
        403,
      )
      expect(send).not.toHaveBeenCalled()
      const result = await fetch(url, { headers })
      expect(result.status).toBe(200)
      expect(result.headers.get('cache-control')).toBe('no-store')
      expect(await result.text()).not.toMatch(/temporary-token|test-only|example-id/)
    } finally {
      server.close()
    }
  })
})
