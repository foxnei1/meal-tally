import type { IncomingMessage, ServerResponse } from 'node:http'
import { ApiFailure, authError, failed, krogerService, readQuery, type Credentials } from './kroger-api.ts'

// Fixed host, independent of request input. Never send the pricing token to a redirect.
const endpoint = 'https://fvhjcouahfetnfpxbxxv.supabase.co/functions/v1/kroger-pricing'
type Settings = Credentials & { KROGER_PROXY_TOKEN?: string }

export function hostedPricing(token: string, send: typeof fetch) {
  return async (input: unknown) => {
    const query = readQuery(input)
    if (!/^[0-9a-f]{64}$/.test(token)) throw new ApiFailure(503, 'Check the local pricing token.')
    const response = await send(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(query),
    })
    if (response.status === 401 || response.status === 403)
      throw new ApiFailure(
        503,
        'The pricing server could not verify this device. Check the local pricing token.',
      )
    if (response.status === 429)
      throw new ApiFailure(429, 'Kroger’s request limit was reached. Please try again later.')
    if (!response.ok) {
      // Only expose a small set of known errors. Never forward raw upstream diagnostics.
      const data = await response.json().catch(() => ({}))
      if (data?.error === authError) throw new ApiFailure(502, authError)
      if (response.status === 404) throw new ApiFailure(404, 'No match at this store. Try another product.')
      throw new ApiFailure(502, failed)
    }
    const data = await response.json()
    if (query.action === 'status') return { configured: data?.configured === true, hosted: true }
    if (query.action === 'locations' && Array.isArray(data?.locations)) return { locations: data.locations }
    if ((query.action === 'search' || query.action === 'product') && Array.isArray(data?.products))
      return { products: data.products }
    throw new ApiFailure(502, failed)
  }
}

export function pricingInput(url: URL) {
  const entries = [...url.searchParams]
  if (new Set(url.searchParams.keys()).size !== entries.length || url.searchParams.has('action'))
    throw new ApiFailure(400, 'Invalid request.')
  return { ...Object.fromEntries(entries), action: url.pathname.slice('/api/kroger/'.length) }
}

// This adapter is for the local pilot. Never expose an unauthenticated API relay
// on a public host. Only the three fixed read operations above can reach Kroger.
export function krogerMiddleware(env: Settings, send: typeof fetch = fetch) {
  const token = env.KROGER_PROXY_TOKEN?.trim()
  const run = token ? hostedPricing(token, send) : krogerService(env, send)
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/kroger/')) return next()
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    try {
      const host = req.headers.host ?? ''
      if (
        !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) ||
        !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
        (req.headers.origin && !['http://' + host, 'https://' + host].includes(req.headers.origin)) ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
        req.headers['x-meal-tally'] !== 'pricing' ||
        req.method !== 'GET'
      )
        throw new ApiFailure(403, 'Use Meal Tally on localhost for Kroger.')
      const url = new URL(req.url, 'http://localhost')
      const data = await run(pricingInput(url))
      res.end(JSON.stringify(data))
    } catch (e) {
      res.statusCode = e instanceof ApiFailure ? e.status : 502
      res.end(JSON.stringify({ error: e instanceof ApiFailure ? e.message : failed }))
    }
  }
}
