import { Buffer } from 'node:buffer'
import { createHash, timingSafeEqual } from 'node:crypto'
import { ApiFailure, type Credentials, failed, krogerService } from '../../../web/server/kroger-api.ts'

const headers = { 'Cache-Control': 'no-store' }
const error = (status: number, message: string) => Response.json({ error: message }, { status, headers })

// Only the local Meal Tally server has the random 256-bit bearer token.
// A missing digest or a public Supabase key must never grant access.
export function pricingEndpoint(
  env: Credentials & { KROGER_PROXY_TOKEN_SHA256?: string },
  send: typeof fetch = fetch,
) {
  const expected = env.KROGER_PROXY_TOKEN_SHA256?.trim() ?? ''
  const run = krogerService(env, send)
  return async (request: Request): Promise<Response> => {
    const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
    if (
      !token || !/^[a-f0-9]{64}$/.test(expected) ||
      !timingSafeEqual(Buffer.from(expected, 'hex'), createHash('sha256').update(token).digest())
    ) {
      return error(401, 'Pricing authorization required.')
    }
    if (request.method !== 'POST') return error(405, 'Use POST.')
    if (request.headers.get('content-type') !== 'application/json') return error(415, 'Use JSON.')
    if (Number(request.headers.get('content-length')) > 2048) return error(413, 'Request too large.')
    try {
      const body = await request.text()
      if (body.length > 2048) return error(413, 'Request too large.')
      let input: unknown
      try {
        input = JSON.parse(body)
      } catch {
        return error(400, 'Invalid JSON.')
      }
      return Response.json(await run(input), { headers })
    } catch (e) {
      return e instanceof ApiFailure ? error(e.status, e.message) : error(502, failed)
    }
  }
}
