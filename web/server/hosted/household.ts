import * as v from 'valibot'
import { historySchema } from '../../src/data/history'
import { checked, recordVersion } from '../../src/data/planRecord'
import { sunday, purchaseSchema } from '../../src/app/kitchen'
import { catalog, sha256 } from '../../src/domain/catalog/generated'
import type { Account } from './auth'
import { rebuildErasedWeek } from './erasedWeek'
import { expired, json, problem, project, readInput, unavailable, type Bindings } from './http'

const house = v.pipe(v.string(), v.uuid())
const version = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2147483647))
const base = { house, version }
// Only stored data may be upgraded. Check the wire identifier before checked()
// can normalize it, so an old client never commits a reply it cannot read.
const currentPlan = v.looseObject({ catalog: v.literal(sha256) })
const input = v.variant('action', [
  v.strictObject({ action: v.literal('read'), known: v.nullable(v.strictObject(base)) }),
  v.strictObject({ action: v.literal('watch'), ...base }),
  v.strictObject({ action: v.literal('history'), ...base, offset: version }),
  v.strictObject({
    action: v.literal('save'),
    ...base,
    plan: currentPlan,
    weeks: v.optional(historySchema),
    restore: v.optional(v.boolean()),
  }),
  v.strictObject({
    action: v.literal('edit'),
    ...base,
    plan: currentPlan,
    weeks: v.optional(historySchema),
  }),
  v.strictObject({
    action: v.literal('check'),
    ...base,
    catalog: v.literal(sha256),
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
  const sessionHouse = account.membership?.status === 'member' ? account.membership.house : undefined
  let args
  let operation
  let watch: { house: string; version: number } | undefined
  try {
    const bytes = Number(request.headers.get('content-length'))
    const value = v.parse(
      input,
      await readInput(
        request,
        bytes > 0 ? Math.min(Math.max(bytes, 4096), 17 * 1024 * 1024) : 2 * 1024 * 1024,
      ),
    )
    const target = value.action === 'read' ? value.known?.house : value.house
    if (sessionHouse && target && target !== sessionHouse) return problem('Access denied.', 403)
    if (value.action === 'history') {
      operation = 'meal_history'
      args = { target: value.house, expected: value.version, skip_rows: value.offset }
    } else if (value.action === 'watch') {
      operation = 'meal_read'
      watch = value
      args = { known_house: value.house, known_version: value.version }
    } else if (value.action === 'read') {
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
      if (plan && (plan.version !== recordVersion || plan.history)) return invalid()
      if (value.action !== 'check' && (value.weeks || ('restore' in value && value.restore))) {
        operation = 'meal_publish'
        args = {
          target: value.house,
          expected: value.version,
          incoming: plan,
          weeks: value.weeks ?? [],
          restoring: value.action === 'save' && !!value.restore,
        }
      } else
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
    if (data?.status === 'linked' && data.reason === 'departed')
      return json({ reason: 'departed', error: 'A former member has a reserved profile.' }, 422)
    if (data?.status === 'linked') return problem('An adult profile is linked or reserved.', 422)
    if (data?.status === 'conflict') return problem('The cloud plan changed.', 409)
    if (operation === 'meal_history') {
      if (data?.status !== 'history' || !Array.isArray(data.weeks)) return unavailable()
      const weeks = data.weeks.map(rebuildErasedWeek)
      if (!v.is(historySchema, weeks)) return unavailable()
      return json({ status: 'history', weeks })
    }
    // A session stays with its household even if membership changes during a read.
    if (data?.status === 'loaded' && sessionHouse && data.house !== sessionHouse)
      return problem('Access denied.', 403)
    if (watch && data?.status === 'loaded' && data.house !== watch.house)
      return problem('Access denied.', 403)
    if (watch && data?.status === 'current') {
      try {
        const signal = await changeSignal(env, watch.house, watch.version, 'listen')
        return json({ status: signal.status === 200 ? 'changed' : 'current' })
      } catch {
        return unavailable()
      }
    }
    if (data?.status === 'current' && operation === 'meal_read') return json({ status: 'current' })
    if (data?.status !== 'loaded' || !v.is(house, data.house) || !v.is(version, data.version))
      return unavailable()
    const plan = data.version === 0 && data.plan === null ? null : checked(data.plan)
    if (operation !== 'meal_read') {
      // A missed notification must never turn a committed edit into a failed save.
      try {
        await changeSignal(env, data.house, data.version, 'notify')
      } catch {
        /* timed recheck */
      }
    }
    return json({ status: 'loaded', house: data.house, version: data.version, savedAt: data.savedAt, plan })
  } catch {
    return unavailable()
  }
}

function changeSignal(env: Bindings, house: string, version: number, action: 'listen' | 'notify') {
  const channel = env.SHOPPERS.get(env.SHOPPERS.idFromName('changes:' + house))
  return channel.fetch(new Request('https://internal.invalid/' + action + '?version=' + version))
}

// Private per-household wake-ups carry no plan or session information. A fresh
// membership-checked read is required after a signal or a timeout.
export class ChangeSignal {
  private latest = 0
  private listeners = new Set<() => void>()
  async handle(url: URL) {
    const version = Number(url.searchParams.get('version'))
    if (url.pathname === '/notify') {
      this.latest = Math.max(this.latest, version)
      for (const wake of this.listeners) wake()
      return new Response(null, { status: 204 })
    }
    if (this.latest <= version) {
      await new Promise<void>((resolve) => {
        const wake = () => {
          clearTimeout(timer)
          this.listeners.delete(wake)
          resolve()
        }
        const timer = setTimeout(wake, 20000)
        this.listeners.add(wake)
      })
    }
    return new Response(null, { status: this.latest > version ? 200 : 204 })
  }
}
