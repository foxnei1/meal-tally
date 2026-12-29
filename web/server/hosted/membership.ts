import { createHash, createHmac, randomUUID } from 'node:crypto'
import * as v from 'valibot'
import { adultKey } from '../../src/app/household'
import {
  expired,
  json,
  problem,
  project,
  readInput,
  unavailable,
  registration,
  type Bindings,
} from './http'
import type { Account } from './auth'
import { recordFor, sample } from '../../src/data/planRecord'

const id = v.pipe(v.string(), v.uuid())
const email = v.pipe(v.string(), v.trim(), v.toLowerCase(), v.maxLength(254), v.email())
const actions = v.variant('action', [
  v.strictObject({ action: v.literal('list') }),
  v.strictObject({ action: v.literal('create'), consent: v.literal(true) }),
  v.strictObject({ action: v.literal('decline'), id }),
  v.strictObject({ action: v.literal('leave'), house: id }),
  v.strictObject({ action: v.literal('link'), profile: adultKey }),
  v.strictObject({ action: v.literal('invite'), email, profile: adultKey }),
  v.strictObject({ action: v.literal('cancel'), id }),
  v.strictObject({ action: v.literal('resend'), id }),
  v.strictObject({ action: v.literal('remove'), id }),
  v.strictObject({ action: v.literal('join'), id, consent: v.literal(true) }),
])
const pending = v.object({ status: v.literal('pending'), id, owner: email, expires: v.string() })
const joined = v.object({
  status: v.literal('member'),
  role: v.picklist(['owner', 'adult']),
  profile: v.nullable(adultKey),
  house: v.optional(id),
  hasPlan: v.optional(v.boolean()),
})
const status = v.variant('status', [pending, joined, v.object({ status: v.literal('unlinked') })])
export type Membership = v.InferOutput<typeof status>

async function bridge(env: Bindings, send: typeof fetch, email: string, invitation: string | null) {
  if (!env.HOUSEHOLD_ACCESS_TOKEN) return { status: 'denied' }
  const response = await send(project + '/functions/v1/household-access', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(invitation ? 16000 : 6500),
    headers: { Authorization: 'Bearer ' + env.HOUSEHOLD_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, invitation }),
  })
  if (!response.ok) throw new Error()
  return response.json()
}
export async function approvedAdult(env: Bindings, send: typeof fetch, address: string) {
  const result = await bridge(env, send, address, null)
  return result.status === 'eligible' && v.is(id, result.id) ? (result.id as string) : undefined
}
async function rpc(env: Bindings, send: typeof fetch, account: Account, command: unknown, self = false) {
  const res = await send(project + (self ? '/rest/v1/rpc/meal_account' : '/rest/v1/rpc/meal_people'), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
    headers: {
      apikey: env.SUPABASE_PUBLISHABLE_KEY!,
      Authorization: 'Bearer ' + account.access,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ command }),
  })
  if (res.status === 401 || res.status === 403) return { status: 'denied' }
  if (!res.ok) throw new Error()
  return res.json()
}
export async function membership(env: Bindings, send: typeof fetch, account: Account) {
  const data = await rpc(env, send, account, { action: 'status' }, registration(env))
  if (data?.status === 'denied') return
  const next = v.parse(status, data)
  const previous = account.membership
  // Pre-4E sessions had no household ID. Require a fresh login before
  // letting such a session use self-service household switching.
  if (registration(env) && next.status === 'member' && !next.house) return
  // An existing session must never follow a removed member into another household.
  if (
    previous?.status === 'member' &&
    (next.status !== 'member' || next.house !== previous.house || next.role !== previous.role)
  )
    return
  return next
}
// The Worker releases the proof to Postgres only on explicit acceptance. The
// invitation ID alone is never sufficient, even with a direct Data API call.
function proof(env: Bindings, invitation: string) {
  return createHmac('sha256', env.HOUSEHOLD_ACCESS_TOKEN!)
    .update('invite:' + invitation)
    .digest('hex')
}
export async function people(request: Request, env: Bindings, account: Account, send: typeof fetch) {
  if (!env.HOUSEHOLD_ACCESS_TOKEN) return unavailable()
  const parsed = v.safeParse(actions, await readInput(request, 1024))
  if (!parsed.success) return problem('Check the email and adult profile.')
  const action = parsed.output
  if (action.action === 'create' || action.action === 'decline' || action.action === 'leave') {
    if (!registration(env)) return problem('Account setup is unavailable.', 403)
    const m = account.membership
    const allowed =
      action.action === 'create'
        ? m?.status === 'unlinked'
        : action.action === 'decline'
          ? m?.status === 'pending' && m.id === action.id
          : m?.status === 'member' && m.role === 'adult' && m.house === action.house
    if (!allowed) return problem('Refresh to check household access.', 409)
    const command = action.action === 'create' ? { ...action, plan: recordFor(sample, 1) } : action
    const result = await rpc(env, send, account, command, true)
    const expected = { create: 'created', decline: 'declined', leave: 'left' }[action.action]
    if (result.status !== expected) return problem('Refresh to check household access.', 409)
    if (action.action === 'leave') return 'left' as const
    return json({ status: expected })
  }
  if (action.action === 'join') {
    if (account.membership?.status !== 'pending' || account.membership.id !== action.id) return expired()
    const result = await rpc(env, send, account, { ...action, proof: proof(env, action.id) })
    return result.status === 'joined' ? json({ status: 'joined' }) : problem('Invitation unavailable.', 403)
  }
  if (account.membership?.status !== 'member' || account.membership.role !== 'owner')
    return problem('Owner access required.', 403)
  if (
    (action.action === 'invite' || action.action === 'resend') &&
    !(await env.AUTH_LIMIT.limit({ key: 'invite:' + account.id })).success
  )
    return problem('Wait a minute before inviting another adult.', 429)
  const invitation = randomUUID()
  const command =
    action.action === 'invite'
      ? {
          ...action,
          id: invitation,
          digest: createHash('sha256').update(proof(env, invitation)).digest('hex'),
        }
      : action
  const data = await rpc(env, send, account, action.action === 'resend' ? { action: 'list' } : command)
  if (data.status === 'denied') return problem('Access denied.', 403)
  if (data.status === 'conflict' && action.action === 'invite' && data.reason === 'departed')
    return json({ reason: 'departed', error: 'A former member has a reserved profile.' }, 409)
  if (data.status === 'conflict') return problem('That address or profile is unavailable.', 409)
  if (data.status !== 'roster') return unavailable()
  let delivered
  if (action.action === 'invite' || action.action === 'resend') {
    const target = v
      .parse(v.array(v.object({ id, email })), data.pending)
      .find((person) => person.id === (action.action === 'resend' ? action.id : invitation))
    if (!target) return problem('This invitation is no longer pending.', 409)
    const outcome = await bridge(env, send, target.email, target.id).catch(() => null)
    delivered = outcome?.status === 'sent'
  }
  return json({ members: data.members, pending: data.pending, departed: data.departed, delivered })
}

// A delete request is bound to the displayed membership and a recent passwordless login.
// Derive the account from the authenticated session, never an ID in a browser command.
export async function deleteAccount(request: Request, env: Bindings, account: Account, send: typeof fetch) {
  const input = v.safeParse(
    v.strictObject({
      confirm: v.literal('DELETE'),
      email,
      scope: v.picklist(['owner', 'adult', 'personal']),
      house: v.nullable(id),
    }),
    await readInput(request, 1024),
  )
  if (!registration(env) || !input.success || input.output.email !== account.email)
    return problem('Confirm your own account.', 400)
  if (!account.authenticatedAt || Date.now() - account.authenticatedAt > 10 * 60 * 1000)
    return problem('Sign in again before deleting your account.', 403)
  const { scope, house } = input.output
  const m = account.membership
  if (
    !m ||
    (m.status === 'member' ? m.role !== scope || m.house !== house : scope !== 'personal' || house !== null)
  )
    return problem('Household access changed.', 409)
  const check = await rpc(
    env,
    send,
    account,
    { action: 'delete_check', scope, house, email: account.email },
    true,
  )
  if (check.status === 'shared')
    return problem('Remove other adult logins before deleting this household.', 409)
  if (check.status !== 'ready') return problem('Check your account again.', 403)
  // Older schemas can approve the preflight without enforcing it at deletion.
  if (check.guarded !== true || check.erasureReady !== true) return unavailable()
  const response = await send(project + '/functions/v1/household-access', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15500),
    headers: { Authorization: 'Bearer ' + env.HOUSEHOLD_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', access: account.access }),
  })
  if (!response.ok || (await response.json()).status !== 'deleted') return unavailable()
  return json({ status: 'deleted' })
}
