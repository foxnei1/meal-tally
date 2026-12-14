import { createHash, createHmac, randomUUID } from 'node:crypto'
import * as v from 'valibot'
import { adultKey } from '../../src/app/household'
import { expired, json, problem, project, readInput, unavailable, type Bindings } from './http'
import type { Account } from './auth'

const id = v.pipe(v.string(), v.uuid())
const email = v.pipe(v.string(), v.trim(), v.toLowerCase(), v.maxLength(254), v.email())
const actions = v.variant('action', [
  v.strictObject({ action: v.literal('list') }),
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
})
export type Membership = v.InferOutput<typeof pending> | v.InferOutput<typeof joined>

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
async function rpc(env: Bindings, send: typeof fetch, account: Account, command: unknown) {
  const res = await send(project + '/rest/v1/rpc/meal_people', {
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
  const data = await rpc(env, send, account, { action: 'status' })
  if (data?.status === 'denied') return
  return v.parse(v.variant('status', [pending, joined]), data)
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
  return json({ members: data.members, pending: data.pending, delivered })
}
