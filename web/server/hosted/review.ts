import { createHash, timingSafeEqual } from 'node:crypto'
import { json, problem, readInput, unavailable, type Bindings } from './http'

export const reviewEnabled = (env: Bindings) => (env.PLAY_REVIEW_CODE?.trim().length ?? 0) >= 20

// This endpoint grants no API privileges. The result only opens a fresh
// synthetic planner in memory. Never mint a token, touch a cookie or forward
// the submitted credential to Auth, the shopper session or the cart.
export async function unlockReview(request: Request, env: Bindings) {
  if (!reviewEnabled(env)) return problem('Review is unavailable.', 404)
  const h = request.headers
  if (
    request.method !== 'POST' ||
    new URL(request.url).origin !== env.APP_ORIGIN ||
    h.get('origin') !== env.APP_ORIGIN ||
    h.get('content-type') !== 'application/json' ||
    h.get('x-meal-tally') !== 'review' ||
    (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin')
  )
    return problem('Open Meal Tally to continue.', 403)
  try {
    const ip = h.get('cf-connecting-ip') ?? 'local'
    if (!(await env.AUTH_LIMIT.limit({ key: 'review:' + ip })).success)
      return problem('Wait a minute before trying again.', 429)
    const body = await readInput(request, 512)
    const digest = (s: string) => createHash('sha256').update(s).digest()
    if (
      !body ||
      typeof body !== 'object' ||
      !('code' in body) ||
      typeof body.code !== 'string' ||
      !timingSafeEqual(digest(body.code), digest(env.PLAY_REVIEW_CODE!))
    )
      return problem('Check the demo access code.', 403)
    return json({ status: 'demo' })
  } catch {
    return unavailable()
  }
}
