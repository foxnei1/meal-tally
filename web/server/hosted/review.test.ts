import { it, expect, vi } from 'vitest'
import { route } from './worker'
import type { Bindings } from './http'

it('opens a demo only with a configured code, without accessing any household or issuing credentials', async () => {
  const origin = 'https://demo.example.test'
  const code = crypto.randomUUID()
  const send = vi.fn()
  const env: Bindings = {
    APP_ORIGIN: origin,
    AUTH_LIMIT: { limit: vi.fn().mockResolvedValue({ success: true }) },
    SHOPPERS: { idFromName: vi.fn(), get: vi.fn() },
  }
  const unlock = (value: string, source = origin) =>
    route(
      new Request(origin + '/api/review', {
        method: 'POST',
        headers: { 'X-Meal-Tally': 'review', 'Content-Type': 'application/json', Origin: source },
        body: JSON.stringify({ code: value }),
      }),
      env,
      send,
    )
  expect((await unlock(code)).status).toBe(404)
  env.PLAY_REVIEW_CODE = code
  expect((await unlock(code, 'https://other.example.test')).status).toBe(403)
  expect((await unlock('wrong')).status).toBe(403)
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await unlock(code)
    expect(response.status).toBe(200)
    expect(response.headers.has('set-cookie')).toBe(false)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.json()).toEqual({ status: 'demo' })
  }
  env.AUTH_LIMIT.limit = vi.fn().mockResolvedValue({ success: false })
  expect((await unlock(code)).status).toBe(429)
  expect(send).not.toHaveBeenCalled()
  expect(env.SHOPPERS.get).not.toHaveBeenCalled()
})
