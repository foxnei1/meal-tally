import { createHash } from 'node:crypto'
import * as v from 'valibot'
import { json, problem, project, random, readInput, unavailable, type Bindings } from './http'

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
const otp = v.strictObject({ email })
export const linkCookie = '__Host-meal-link'
// Older links have no timestamp. It only controls the resend hint, never access.
function linkProof(request: Request) {
  return request.headers
    .get('cookie')
    ?.match(/(?:^|;\s*)__Host-meal-link=([\w-]{43})\.([\w-]{43})(?:\.(\d{10}))?(?:;|$)/)
}
export function pendingLink(request: Request) {
  const proof = linkProof(request)
  if (!proof) return
  const age = Math.floor(Date.now() / 1000) - Number(proof[3] ?? 0)
  return Math.max(0, 60 - Math.max(0, age))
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
export function session(account: Account) {
  return json({
    status: 'active',
    id: account.id,
    email: account.email,
    tag: account.tag,
    expires: account.until,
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
  // Both the immutable Auth ID and confirmed email must match the private pilot roster.
  function accept(raw: unknown, address: string, previous?: Account): Account | undefined {
    const result = v.safeParse(grant, raw)
    if (!result.success) return
    const { user, access_token, refresh_token, expires_in } = result.output
    if (
      !users ||
      users[user.id] !== address ||
      user.email !== address ||
      (previous && user.id !== previous.id)
    )
      return
    const now = Date.now()
    return {
      id: user.id,
      email: address,
      tag: previous?.tag ?? random(),
      access: access_token,
      refresh: refresh_token,
      renewAt: now + expires_in * 1000 - Math.min(60000, expires_in * 250),
      checkAt: now + 300000,
      until: previous?.until ?? now + 7 * 86400000,
    }
  }
  async function requestLink(request: Request) {
    const input = v.safeParse(otp, await readInput(request, 1024))
    if (!input.success) return problem('Enter a valid email address.')
    const address = input.output.email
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
          '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600',
      )
      return response
    }
    if (!users) return unavailable()
    if (!Object.values(users).includes(address)) return sent()
    const target = encodeURIComponent(env.APP_ORIGIN + '/api/auth/callback')
    const response = await auth('otp?redirect_to=' + target, {
      email: address,
      create_user: false,
      code_challenge: digest(verifier),
      code_challenge_method: 's256',
    })
    if (response.status === 429) return linkLimit(response)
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
    const address = Object.values(users).find((value) => digest(proof[1] + value) === proof[2])
    if (!address) return invalid
    const response = await auth('token?grant_type=pkce', { auth_code: code, code_verifier: proof[1] })
    if (!response.ok) return invalid
    return accept(await response.json(), address) ?? invalid
  }
  async function validate(account: Account): Promise<Account | undefined> {
    if (!users || users[account.id] !== account.email || account.until <= Date.now()) return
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
  return { requestLink, signIn, validate, revoke }
}
