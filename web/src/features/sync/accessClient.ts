import * as v from 'valibot'
import { shopFetch } from '../auth/session'

const id = v.pipe(v.string(), v.uuid())
const email = v.pipe(v.string(), v.email())
const roster = v.object({
  members: v.array(
    v.object({ id, email, profile: v.nullable(v.string()), role: v.picklist(['owner', 'adult']) }),
  ),
  pending: v.array(v.object({ id, email, profile: v.string(), expires: v.string() })),
  delivered: v.optional(v.boolean()),
})
export type Roster = v.InferOutput<typeof roster>
type Manage =
  | { action: 'list' }
  | { action: 'link'; profile: string }
  | { action: 'invite'; email: string; profile: string }
  | { action: 'cancel' | 'remove' | 'resend'; id: string }
async function send(command: Manage | { action: 'join'; consent: true; id: string }) {
  const result = await shopFetch('/api/household/people', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'X-Meal-Tally': 'household', 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify(command),
  })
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
