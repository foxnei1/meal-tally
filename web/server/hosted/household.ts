import * as v from 'valibot'
import { checked, recordVersion } from '../../src/data/planRecord'
import { sunday, purchaseSchema } from '../../src/app/kitchen'
import { catalog } from '../../src/domain/catalog/generated'
import type { Account } from './auth'
import { expired, json, problem, project, readInput, unavailable, type Bindings } from './http'

const house = v.pipe(v.string(), v.uuid())
const version = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2147483647))
const base = { house, version }
const input = v.variant('action', [
  v.strictObject({ action: v.literal('read'), known: v.nullable(v.strictObject(base)) }),
  v.strictObject({ action: v.literal('save'), ...base, plan: v.unknown() }),
  v.strictObject({ action: v.literal('edit'), ...base, plan: v.unknown() }),
  v.strictObject({
    action: v.literal('check'),
    ...base,
    item: v.strictObject({
      week: sunday,
      food: v.picklist(Object.keys(catalog.ingredients)),
      purchase: v.nullable(purchaseSchema),
    }),
  }),
])

// No service key or client-supplied account ID. Postgres checks auth.uid() on every operation.
export async function household(request: Request, env: Bindings, account: Account, send: typeof fetch) {
  const invalid = () => problem('Check the household data and try again.')
  let args
  let operation
  try {
    const bytes = Number(request.headers.get('content-length'))
    const value = v.parse(
      input,
      await readInput(request, bytes > 0 && bytes <= 4096 ? 4096 : 2 * 1024 * 1024),
    )
    if (value.action === 'read') {
      operation = 'meal_read'
      args = { known_house: value.known?.house ?? null, known_version: value.known?.version ?? null }
    } else {
      if (
        value.action === 'save' &&
        account.membership?.status === 'member' &&
        account.membership.role !== 'owner'
      )
        return problem('Only the owner can replace the household.', 403)
      operation = value.action === 'edit' ? 'meal_edit' : 'meal_write'
      const plan = value.action !== 'check' ? checked(value.plan) : null
      if (plan && plan.version !== recordVersion) return invalid()
      args = {
        target: value.house,
        expected: value.version,
        incoming: plan,
        item: value.action === 'check' ? value.item : null,
      }
    }
  } catch {
    return invalid()
  }
  try {
    const res = await send(project + '/rest/v1/rpc/' + operation, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(8500),
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY!,
        Authorization: 'Bearer ' + account.access,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    })
    if (res.status === 401) return expired()
    if (res.status === 403) return problem('Access denied.', 403)
    if (!res.ok) return unavailable()
    const data = await res.json()
    if (data?.status === 'denied') return problem('Access denied.', 403)
    if (data?.status === 'invalid') return invalid()
    if (data?.status === 'linked') return problem('An adult profile still has account access.', 422)
    if (data?.status === 'conflict') return problem('The cloud plan changed.', 409)
    if (data?.status === 'current' && operation === 'meal_read') return json({ status: 'current' })
    if (data?.status !== 'loaded' || !v.is(house, data.house) || !v.is(version, data.version))
      return unavailable()
    const plan = data.version === 0 && data.plan === null ? null : checked(data.plan)
    return json({ status: 'loaded', house: data.house, version: data.version, savedAt: data.savedAt, plan })
  } catch {
    return unavailable()
  }
}
