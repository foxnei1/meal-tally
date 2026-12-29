import * as v from 'valibot'
import { apiFetch } from './reviewMode'

const membership = v.variant('status', [
  v.object({ status: v.literal('unlinked') }),
  v.object({
    status: v.literal('pending'),
    id: v.pipe(v.string(), v.uuid()),
    owner: v.pipe(v.string(), v.email()),
    expires: v.string(),
  }),
  v.object({
    status: v.literal('member'),
    role: v.picklist(['owner', 'adult']),
    profile: v.nullable(v.string()),
    house: v.optional(v.pipe(v.string(), v.uuid())),
    hasPlan: v.optional(v.boolean()),
  }),
])
export type Access = v.InferOutput<typeof membership>
export type MemberAccess = Extract<Access, { status: 'member' }>
const current = v.variant('status', [
  v.object({
    status: v.literal('active'),
    id: v.pipe(v.string(), v.uuid()),
    email: v.pipe(v.string(), v.email()),
    tag: v.pipe(v.string(), v.regex(/^[\w-]{43}$/)),
    expires: v.number(),
    membership: v.optional(membership),
    registration: v.optional(v.boolean()),
  }),
  v.object({
    status: v.literal('signed-out'),
    review: v.optional(v.boolean()),
    registration: v.optional(v.boolean()),
    resendAfter: v.optional(v.number()),
    pendingSignup: v.optional(v.boolean()),
    deletedAccount: v.optional(v.pipe(v.string(), v.uuid())),
  }),
  v.object({ status: v.literal('local') }),
])
export type Session = v.InferOutput<typeof current>
export const recheck = 'meal-tally:recheck'
let tag: string | undefined

// This tag only distinguishes open tabs. The actual credential is an HttpOnly cookie.
export function setSessionTag(value?: string) {
  tag = value
}
export async function shopFetch(path: string, init: RequestInit) {
  const active = tag
  if (!active) return apiFetch(path, init)
  const headers = new Headers(init.headers)
  headers.set('X-Meal-Session', active)
  const result = await apiFetch(path, { ...init, headers })
  if (result.status === 401 && active === tag) window.dispatchEvent(new Event(recheck))
  return result
}

export class LinkLimit extends Error {
  seconds: number
  constructor(data: unknown, header: string | null) {
    const seconds = Number(header)
    const wait = Number.isInteger(seconds) && seconds > 0 && seconds <= 86400 ? seconds : 0
    const limit = v.is(v.object({ limit: v.string() }), data) ? data.limit : ''
    super(
      limit === 'email'
        ? 'Meal Tally has reached its hourly email limit across all devices. No new email was sent.' +
            (wait
              ? ''
              : ' Try again an hour after the last sign-in email, including one requested on another device.')
        : limit === 'resend'
          ? 'A link was requested recently. Check your inbox before asking for another.'
          : 'Too many sign-in requests. ' +
            (wait ? 'Please wait to try again.' : 'Try again in a few minutes.'),
    )
    this.seconds = wait
  }
}

export async function auth(
  action: 'session' | 'link' | 'logout' | 'invite',
  input?: Record<string, string | boolean>,
) {
  const response = await apiFetch('/api/auth/' + action, {
    method: input ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: {
      'X-Meal-Tally': 'auth',
      ...(input ? { 'Content-Type': 'application/json' } : {}),
      ...(action === 'logout' && tag ? { 'X-Meal-Session': tag } : {}),
    },
    body: input ? JSON.stringify(input) : undefined,
  })
  const data: unknown = await response.json()
  if (!response.ok) {
    if (action === 'invite')
      throw new Error(
        response.status === 429
          ? 'Wait a minute before trying again.'
          : 'Couldn’t verify this code. Check your email address and use the newest code.',
      )
    if (response.status === 429 && action === 'link')
      throw new LinkLimit(data, response.headers.get('Retry-After'))
    if (response.status === 400 && action === 'link') throw new Error('Enter a valid email address.')
    throw new Error('Sign-in is unavailable. Check your connection and try again.')
  }
  if (action === 'link' && v.is(v.object({ status: v.literal('sent') }), data)) return
  const state = v.parse(current, data)
  if (state.status === 'local' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
    throw new Error()
  if (action === 'logout' && state.status !== 'signed-out') throw new Error()
  return state
}
