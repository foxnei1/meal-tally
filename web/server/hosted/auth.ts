import { createHash } from 'node:crypto'
import { approvedAdult, type Membership } from './membership'
import * as v from 'valibot'
import { json, problem, project, random, readInput, unavailable, registration, type Bindings } from './http'

const email = v.pipe(v.string(), v.trim(), v.toLowerCase(), v.maxLength(254), v.email())
const roster = v.record(v.pipe(v.string(), v.uuid()), email)
const identity = v.object({
  id: v.pipe(v.string(), v.uuid()),
  email,
  email_confirmed_at: v.pipe(v.string(), v.nonEmpty()),
  is_anonymous: v.optional(v.literal(false)),
})
const grant = v.object({
  user: identity,
  access_token: v.pipe(v.string(), v.nonEmpty()),
  refresh_token: v.pipe(v.string(), v.nonEmpty()),
  expires_in: v.pipe(v.number(), v.minValue(1)),
})
const otp = v.strictObject({
  email,
  signup: v.optional(v.literal(true)),
  android: v.optional(v.literal(true)),
  download: v.optional(v.literal(true)),
})
export const linkCookie = '__Host-meal-link'
// The optional flags restore the inbox prompt and a fixed web destination.
// Older links can omit the timestamp and both flags.
function linkProof(request: Request) {
  return request.headers
    .get('cookie')
    ?.match(/(?:^|;\s*)__Host-meal-link=([\w-]{43})\.([\w-]{43})(?:\.(\d{10})(\.signup)?(\.download)?)?(?:;|$)/)
}
export function downloadReturn(request: Request) {
  return !!linkProof(request)?.[5]
}
export function pendingLink(request: Request) {
  const proof = linkProof(request)
  if (!proof) return
  const age = Math.floor(Date.now() / 1000) - Number(proof[3] ?? 0)
  return { resendAfter: Math.max(0, 60 - Math.max(0, age)), pendingSignup: proof[4] ? true : undefined }
}

export function limited(limit: 'email' | 'resend' | 'requests', seconds?: number) {
  const result = json({ error: 'Sign-in temporarily limited.', limit }, 429)
  if (seconds && Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 86400)
    result.headers.set('Retry-After', String(seconds))
  return result
}

async function linkLimit(response: Response) {
  const retry = response.headers.get('Retry-After')?.trim() ?? ''
  const delay = /^\d+$/.test(retry) ? Number(retry) : Math.ceil((Date.parse(retry) - Date.now()) / 1000)
  const wait = delay > 0 && delay <= 86400 ? delay : undefined
  const data = await response.json().catch(() => null)
  const code = response.headers.get('x-sb-error-code') ?? data?.error_code ?? data?.code
  const message = String(data?.msg ?? data?.message ?? '')
  // Auth uses over_email_send_rate_limit for both the short per-user cooldown
  // and the shared email quota. Never forward the raw provider message.
  const cooldown = message.match(/only request this after (\d{1,5}) seconds?\b/i)
  if (cooldown) return limited('resend', wait ?? Math.max(1, Number(cooldown[1])))
  if (code === 'over_email_send_rate_limit' || /email rate limit exceeded/i.test(message))
    return limited('email', wait)
  return limited('requests', wait)
}

const digest = (value: string) => createHash('sha256').update(value).digest('base64url')
export type Account = {
  id: string
  email: string
  tag: string
  access: string
  refresh: string
  renewAt: number
  checkAt: number
  until: number
  membership?: Membership
  invited?: boolean
  authenticatedAt?: number
}
export function accounts(env: Bindings) {
  if (!env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')) return
  try {
    const entries = v.parse(roster, JSON.parse(env.PILOT_ACCOUNTS ?? ''))
    const addresses = Object.values(entries)
    if (addresses.length && new Set(addresses).size === addresses.length) return entries
  } catch {
    /* Missing or partial configuration cannot enable access. */
  }
}
export function session(account: Account, env: Bindings) {
  return json({
    status: 'active',
    id: account.id,
    email: account.email,
    tag: account.tag,
    expires: account.until,
    membership: account.membership,
    registration: registration(env) || undefined,
  })
}

export function authApi(env: Bindings, send: typeof fetch) {
  const users = accounts(env)
  function auth(path: string, data?: unknown, access?: string) {
    return send(project + '/auth/v1/' + path, {
      method: data ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(7500),
      headers: {
        'Content-Type': 'application/json',
        apikey: env.SUPABASE_PUBLISHABLE_KEY!,
        ...(access ? { Authorization: 'Bearer ' + access } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    })
  }
  // Accept credentials only from a direct HTTPS response from our Auth project.
  // The Worker rechecks actual membership before it can open a household.
  async function accept(raw: unknown, address: string, previous?: Account): Promise<Account | undefined> {
    const result = v.safeParse(grant, raw)
    if (!result.success) return
    const { user, access_token, refresh_token, expires_in } = result.output
    if (
      !users ||
      user.email !== address ||
      (!registration(env) &&
        users[user.id] !== address &&
        (users[user.id] || (await approvedAdult(env, send, address)) !== user.id)) ||
      (previous && user.id !== previous.id)
    )
      return
    const now = Date.now()
    return {
      id: user.id,
      invited: !users[user.id],
      membership: previous?.membership,
      email: address,
      tag: previous?.tag ?? random(),
      access: access_token,
      refresh: refresh_token,
      renewAt: now + expires_in * 1000 - Math.min(60000, expires_in * 250),
      checkAt: now + 300000,
      authenticatedAt: previous ? previous.authenticatedAt : now,
      until: previous?.until ?? now + 7 * 86400000,
    }
  }
  async function requestLink(request: Request) {
    const input = v.safeParse(otp, await readInput(request, 1024))
    if (!input.success) return problem('Enter a valid email address.')
    const address = input.output.email
    const signup = input.output.signup === true
    const verifier = random()
    const sent = () => {
      const response = json({ status: 'sent' })
      response.headers.set(
        'Set-Cookie',
        linkCookie +
          '=' +
          verifier +
          '.' +
          digest(verifier + address) +
          '.' +
          Math.floor(Date.now() / 1000) +
          (signup ? '.signup' : '') +
          (input.output.download && !input.output.android ? '.download' : '') +
          '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600',
      )
      return response
    }
    if (!users) return unavailable()
    if (signup && !registration(env)) return problem('Registration is closed.', 403)
    if (
      !registration(env) &&
      !Object.values(users).includes(address) &&
      !(await approvedAdult(env, send, address))
    )
      return sent()
    const target = encodeURIComponent(env.APP_ORIGIN + (input.output.android ? '/api/auth/android' : '/api/auth/callback'))
    const response = await auth('otp?redirect_to=' + target, {
      email: address,
      create_user: signup,
      code_challenge: digest(verifier),
      code_challenge_method: 's256',
    })
    if (response.status === 429) return linkLimit(response)
    // Unknown sign-in addresses receive the same prompt. Only explicit signup creates a user.
    if (!signup && registration(env) && [400, 422].includes(response.status)) {
      const data = await response
        .clone()
        .json()
        .catch(() => null)
      if (['signup_disabled', 'user_not_found', 'otp_disabled'].includes(data?.error_code ?? data?.code))
        return sent()
    }
    if (!response.ok) return unavailable()
    return sent()
  }
  async function signIn(request: Request) {
    const params = new URL(request.url).searchParams
    const code = params.get('code')
    const proof = linkProof(request)
    const invalid = problem('Request a fresh link in the same browser.')
    if (
      !proof ||
      !users ||
      params.has('error') ||
      params.getAll('code').length !== 1 ||
      !code ||
      code.length > 512
    )
      return invalid
    const known = Object.values(users).find((value) => digest(proof[1] + value) === proof[2])
    if (!known && !env.HOUSEHOLD_ACCESS_TOKEN) return invalid
    const response = await auth('token?grant_type=pkce', { auth_code: code, code_verifier: proof[1] })
    if (!response.ok) return invalid
    const data = await response.json()
    const address = known ?? data?.user?.email?.trim().toLowerCase()
    if (!address || digest(proof[1] + address) !== proof[2]) return invalid
    return (await accept(data, address)) ?? invalid
  }
  async function redeem(request: Request) {
    const parsed = v.safeParse(
      v.strictObject({ email, token: v.pipe(v.string(), v.regex(/^\d{6,10}$/)) }),
      await readInput(request, 1024),
    )
    const invalid = problem('This code is invalid or expired. Ask the owner to resend it.')
    if (!parsed.success || !env.HOUSEHOLD_ACCESS_TOKEN) return invalid
    const { email: address, token } = parsed.output
    const recipient = await approvedAdult(env, send, address)
    if (!recipient) return invalid
    const result = await auth('verify', { type: 'email', email: address, token })
    if (result.status === 429) return limited('requests', 60)
    if (!result.ok) return invalid
    const account = await accept(await result.json(), address)
    return account?.id === recipient ? account : invalid
  }
  async function validate(account: Account): Promise<Account | undefined> {
    if (!users || (!account.invited && users[account.id] !== account.email) || account.until <= Date.now())
      return
    if (
      !registration(env) &&
      account.invited &&
      (!env.HOUSEHOLD_ACCESS_TOKEN ||
        (account.checkAt <= Date.now() && (await approvedAdult(env, send, account.email)) !== account.id))
    )
      return
    const refresh = account.renewAt <= Date.now()
    if (!refresh && account.checkAt > Date.now()) return account
    const r = refresh
      ? await auth('token?grant_type=refresh_token', { refresh_token: account.refresh })
      : await auth('user', undefined, account.access)
    if (r.status === 429 || r.status >= 500) throw new Error('Auth unavailable')
    if (!r.ok) return
    if (refresh) return accept(await r.json(), account.email, account)
    const user = v.safeParse(identity, await r.json())
    if (!user.success || user.output.id !== account.id || user.output.email !== account.email) return
    return { ...account, checkAt: Date.now() + 300000 }
  }
  async function revoke(account: Account) {
    // The local object and cookie are invalidated even when Auth is unreachable.
    await auth('logout?scope=local', {}, account.access).catch(() => undefined)
  }
  return { requestLink, signIn, redeem, validate, revoke }
}
