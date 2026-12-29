import * as v from 'valibot'
import { shopFetch } from '../auth/session'

const id = v.pipe(v.string(), v.uuid())
const email = v.pipe(v.string(), v.email())
const roster = v.object({
  members: v.array(
    v.object({ id, email, profile: v.nullable(v.string()), role: v.picklist(['owner', 'adult']) }),
  ),
  pending: v.array(v.object({ id, email, profile: v.string(), expires: v.string() })),
  departed: v.optional(v.array(v.string())),
  delivered: v.optional(v.boolean()),
})
export const reservationNotice =
  'A former member’s profile is reserved. You can invite them back to that profile. To restore a backup or invite someone new, wait until they rejoin or delete their account, or contact support.'

export type Roster = v.InferOutput<typeof roster>
type Manage =
  | { action: 'list' }
  | { action: 'link'; profile: string }
  | { action: 'invite'; email: string; profile: string }
  | { action: 'cancel' | 'remove' | 'resend'; id: string }
type Setup =
  | { action: 'create'; consent: true }
  | { action: 'decline'; id: string }
  | { action: 'leave'; house: string }
async function send(command: Manage | Setup | { action: 'join'; consent: true; id: string }) {
  const result = await shopFetch('/api/household/people', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'X-Meal-Tally': 'household', 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify(command),
  })
  if (result.status === 409 && command.action === 'invite') {
    const detail = await result.json().catch(() => null)
    if (detail?.reason === 'departed') throw new Error(reservationNotice)
  }
  if (result.status === 409 && ['create', 'decline', 'leave'].includes(command.action))
    throw new Error('Household access changed. Refresh to check your invitation or plan.')
  if (result.status === 409)
    throw new Error('The address or profile is unavailable. Refresh the list and try again.')
  if (result.status === 429) throw new Error('Please wait a minute before trying again.')
  if (result.status === 403 || result.status === 401)
    throw new Error('Access has changed. Sign in again to check.')
  if (!result.ok) throw new Error('Couldn’t confirm the change. Refresh before trying again.')
  return result.json()
}
export async function manage(command: Manage) {
  return v.parse(roster, await send(command))
}
export async function join(id: string) {
  v.parse(v.object({ status: v.literal('joined') }), await send({ action: 'join', id, consent: true }))
}
export const sharing =
  'Adults can see and edit everyone’s plans, measurements, goals, weigh-ins and food logs. They share groceries and budgets. Each person connects to Kroger separately.'

export async function setup(command: Setup) {
  const reply = await send(command)
  if (reply.status !== { create: 'created', decline: 'declined', leave: 'left' }[command.action])
    throw new Error('Refresh to check your household before trying again.')
}
