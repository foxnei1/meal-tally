import { afterEach, expect, it, vi } from 'vitest'
import { auth } from './session'

afterEach(() => vi.unstubAllGlobals())

it('restores a pending link after the cooldown even when the remaining time is zero', async () => {
  const state = { status: 'signed-out', resendAfter: 0 }
  const fetch = vi.fn().mockResolvedValue(Response.json(state))
  vi.stubGlobal('fetch', fetch)
  expect(await auth('session')).toEqual(state)
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    '/api/auth/session',
    expect.objectContaining({ method: 'GET' }),
  )
})

it.each([
  ['email', '', 0, /hourly email limit.*an hour after/],
  ['email', '75', 75, /hourly email limit.*sent\.$/],
  ['resend', '14', 14, /Check your inbox/],
  ['requests', '60', 60, /Too many sign-in requests/],
] as const)(
  'gives specific %s feedback with retry header "%s" without resending',
  async (limit, header, seconds, message) => {
    const reply = Response.json({ limit }, { status: 429, headers: { 'Retry-After': header } })
    const fetch = vi.fn().mockResolvedValue(reply)
    vi.stubGlobal('fetch', fetch)
    await expect(auth('link', { email: 'alex@example.test' })).rejects.toMatchObject({
      seconds,
      message: expect.stringMatching(message),
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)
