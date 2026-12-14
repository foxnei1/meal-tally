import { Buffer } from 'node:buffer'
import * as v from 'valibot'

export type Method = keyof typeof modes
export type Location = { id: string; name: string; address: string }
export type Product = {
  id: string
  upc?: string
  pickup?: boolean
  delivery?: boolean
  title: string
  size: string
  soldBy: string
  regular: number | null
  promo: number | null
  stock: string
  available: boolean
  aisle: string
  expires: number
  displayOnly?: boolean
}
const base = 'https://api.kroger.com/v1/'
const modes = { instore: 'ais', curbside: 'csp', delivery: 'dth' }
const method = v.picklist(['instore', 'curbside', 'delivery'])
const store = v.pipe(v.string(), v.regex(/^\d{8}$/))
const query = v.variant('action', [
  v.strictObject({ action: v.literal('status') }),
  v.strictObject({ action: v.literal('locations'), zip: v.pipe(v.string(), v.regex(/^\d{5}$/)) }),
  v.strictObject({
    action: v.literal('search'),
    store,
    method,
    term: v.pipe(
      v.string(),
      v.trim(),
      v.minLength(2),
      v.maxLength(80),
      v.check((s) => s.split(/\s+/).length <= 8 && !/[\r\n]/.test(s)),
    ),
  }),
  v.strictObject({
    action: v.literal('product'),
    store,
    method,
    id: v.pipe(v.string(), v.regex(/^\d{13}$/)),
  }),
])
const price = v.object({
  regular: v.nullish(v.number()),
  promo: v.nullish(v.number()),
  expirationDate: v.nullish(v.object({ value: v.nullish(v.string()) })),
  effectiveDate: v.nullish(v.object({ value: v.nullish(v.string()) })),
})
const text = v.nullish(v.string())
const product = v.object({
  productId: v.pipe(v.string(), v.regex(/^\d{13}$/)),
  upc: text,
  description: v.string(),
  aisleLocations: v.nullish(v.array(v.object({ number: text }))),
  items: v.array(
    v.object({
      itemId: text,
      price: v.nullish(price),
      soldBy: text,
      size: text,
      inventory: v.nullish(v.object({ stockLevel: text })),
      fulfillment: v.nullish(
        v.object({
          instore: v.nullish(v.boolean()),
          curbside: v.nullish(v.boolean()),
          delivery: v.nullish(v.boolean()),
        }),
      ),
    }),
  ),
})
const location = v.object({
  locationId: store,
  name: v.string(),
  address: v.object({ addressLine1: text, city: text, state: text, zipCode: text }),
})
const toCents = (n?: number | null) => (n && n > 0 && n < 1000000 ? Math.round(n * 100) || null : null)
function normalize(value: unknown, mode: Method, expires: number): Product | undefined {
  const result = v.safeParse(product, value)
  if (!result.success) return
  const p = result.output
  const item = p.items.find((i) => i.itemId === p.productId) ?? p.items[0]
  if (!item) return
  const now = Date.now()
  const until = Date.parse(item.price?.expirationDate?.value ?? '')
  const starts = Date.parse(item.price?.effectiveDate?.value ?? '')
  return {
    id: p.productId,
    upc: item.itemId || p.upc || p.productId,
    pickup: item.fulfillment?.curbside ?? undefined,
    delivery: item.fulfillment?.delivery ?? undefined,
    title: p.description.slice(0, 180),
    size: item.size?.slice(0, 60) ?? '',
    soldBy: item.soldBy?.toLowerCase() ?? '',
    regular: toCents(item.price?.regular),
    promo: starts > now || until <= now ? null : toCents(item.price?.promo),
    available: item.fulfillment?.[mode] !== false,
    stock: item.inventory?.stockLevel ?? '',
    aisle: p.aisleLocations?.[0]?.number ?? '',
    expires: until > now ? Math.min(expires, until) : expires,
  }
}
export class ApiFailure extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
const configError = 'Kroger credentials are missing on the pricing server. You can still use manual prices.'
export const authError =
  'Kroger rejected the app credentials. Check the client ID, secret and public Products access.'
export const failed = 'Kroger could not complete the request. Try again later.'
const limited = 'Kroger’s request limit was reached. Please try again later.'
export type Credentials = { KROGER_CLIENT_ID?: string; KROGER_CLIENT_SECRET?: string }
export function readQuery(input: unknown) {
  const parsed = v.safeParse(query, input)
  if (!parsed.success)
    throw new ApiFailure(400, 'Check your ZIP code, product or search term (up to eight words).')
  return parsed.output
}
export function krogerService(env: Credentials, send: typeof fetch = fetch) {
  const client = env.KROGER_CLIENT_ID?.trim(),
    secret = env.KROGER_CLIENT_SECRET?.trim()
  const configured = !!(client && secret)
  let token: Promise<string> | undefined
  let validUntil = 0
  function access() {
    if (token && Date.now() < validUntil) return token
    validUntil = Infinity
    token = (async () => {
      const r = await send(base + 'connect/oauth2/token', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: 'Basic ' + Buffer.from(client + ':' + secret).toString('base64'),
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'product.compact' }),
      })
      if (!r.ok)
        throw new ApiFailure(
          r.status === 429 ? 429 : 502,
          r.status === 429 ? limited : r.status < 500 ? authError : failed,
        )
      const { access_token, expires_in } = v.parse(
        v.object({ access_token: v.pipe(v.string(), v.minLength(1)), expires_in: v.number() }),
        await r.json(),
      )
      validUntil = Date.now() + Math.max(0, expires_in - 60) * 1000
      return access_token
    })().catch((err) => {
      token = undefined
      throw err
    })
    return token
  }
  async function get(path: string, params: Record<string, string>, retry = true): Promise<Response> {
    const current = access()
    const r = await send(base + path + '?' + new URLSearchParams(params), {
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + (await current), Accept: 'application/json' },
    })
    if (r.status === 401 && retry) {
      if (current === token) token = undefined
      return get(path, params, false)
    }
    if (r.status === 429) throw new ApiFailure(429, limited)
    if (r.status === 401 || r.status === 403) throw new ApiFailure(502, authError)
    if (r.status === 404 && path.startsWith('products/')) return Response.json({ data: [] })
    if (r.status === 404) throw new ApiFailure(404, 'No match at this store. Try another product.')
    if (!r.ok) throw new ApiFailure(502, failed)
    return r
  }
  return async (input: unknown) => {
    const args = readQuery(input)
    if (args.action === 'status') return { configured }
    if (!configured) throw new ApiFailure(503, configError)
    if (args.action === 'locations') {
      const res = await get('locations', { 'filter.zipCode.near': args.zip, 'filter.limit': '12' })
      const result = v.parse(v.object({ data: v.array(v.unknown()) }), await res.json())
      const locations: Location[] = result.data.flatMap((row) => {
        const x = v.safeParse(location, row)
        if (!x.success) return []
        const { locationId, name, address: a } = x.output
        return [
          {
            id: locationId,
            name,
            address: [a.addressLine1, a.city, a.state, a.zipCode].filter(Boolean).join(', '),
          },
        ]
      })
      return { locations }
    }
    const params = { 'filter.locationId': args.store }
    const res =
      args.action === 'search'
        ? await get('products', {
            ...params,
            'filter.term': args.term,
            'filter.fulfillment': modes[args.method],
            'filter.limit': '12',
          })
        : await get('products/' + args.id, params)
    const { data } = v.parse(v.object({ data: v.unknown() }), await res.json())
    const rows = Array.isArray(data) ? data : [data]
    const cache = res.headers.get('cache-control') ?? ''
    const age = Number(res.headers.get('age')) || 0
    const maxAge = Number(cache.match(/(?:^|,)\s*max-age=(\d+)/i)?.[1] ?? 300)
    // A non-cacheable response belongs to the currently rendered basket only.
    // Do not reuse it when navigating to another week or a swap preview.
    const displayOnly = /\b(?:no-cache|no-store)\b/i.test(cache) || maxAge <= age
    const seconds = displayOnly ? 300 : Math.min(300, maxAge - age)
    const expires = Date.now() + 1000 * seconds
    const products = rows
      .map((row) => normalize(row, args.method, expires))
      .filter((p): p is Product => !!p && (args.action === 'search' || p.id === args.id))
    if (displayOnly) for (const item of products) item.displayOnly = true
    return { products }
  }
}
