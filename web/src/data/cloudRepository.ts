import { historySchema, type Snapshot } from './history'
import * as v from 'valibot'
import { shopFetch } from '../features/auth/session'
import { reservationNotice } from '../features/sync/accessClient'
import { sha256 } from '../domain/catalog/generated'
import { checked, recordFor, type LocalPlan } from './planRecord'
import { equalPurchase, type Shopping } from '../app/kitchen'

const reply = v.strictObject({
  status: v.literal('loaded'),
  house: v.pipe(v.string(), v.uuid()),
  version: v.pipe(v.number(), v.integer(), v.minValue(0)),
  savedAt: v.nullable(
    v.pipe(
      v.string(),
      v.check((s) => Number.isFinite(Date.parse(s))),
    ),
  ),
  plan: v.unknown(),
})
export type Head = { house: string; version: number; savedAt: string | null; plan: LocalPlan | null }
export type Published = Head & { plan: LocalPlan }
export class SyncError extends Error {
  kind: 'denied' | 'conflict' | 'invalid' | 'offline' | 'linked' | 'departed'
  constructor(kind: SyncError['kind']) {
    super(
      {
        denied: 'Household access is unavailable. Sign in again or check membership.',
        departed: reservationNotice,
        linked:
          'This profile is linked or reserved. Keep the original adult and use a backup made after they joined. For a former member, contact support before restoring.',
        conflict: 'Another device saved changes first. Your edit was not applied.',
        invalid: 'This plan could not be verified. Check the data and reload the latest app.',
        offline: 'Couldn’t reach your cloud plan. Check your connection and try again.',
      }[kind],
    )
    this.kind = kind
  }
}
async function call(body: unknown, watch?: AbortSignal): Promise<unknown> {
  const text = JSON.stringify(body)
  if (new TextEncoder().encode(text).length > 17 * 1024 * 1024) throw new SyncError('invalid')
  let res: Response
  try {
    res = await shopFetch('/api/household', {
      method: 'POST',
      headers: { 'X-Meal-Tally': 'household', 'Content-Type': 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: watch ? AbortSignal.any([watch, AbortSignal.timeout(37000)]) : AbortSignal.timeout(13000),
      body: text,
    })
  } catch {
    throw new SyncError('offline')
  }
  if (res.status === 403 || res.status === 401) throw new SyncError('denied')
  if (res.status === 409) throw new SyncError('conflict')
  if (res.status === 422) {
    const detail = await res.json().catch(() => null)
    throw new SyncError(detail?.reason === 'departed' ? 'departed' : 'linked')
  }
  if (res.status === 400) throw new SyncError('invalid')
  if (!res.ok) throw new SyncError('offline')
  try {
    return await res.json()
  } catch {
    throw new SyncError('invalid')
  }
}
async function request(body: unknown, watch?: AbortSignal): Promise<Head | null> {
  const raw = await call(body, watch)
  try {
    if (watch && v.is(v.strictObject({ status: v.literal('changed') }), raw))
      return request({ action: 'read', known: null })
    if (v.is(v.strictObject({ status: v.literal('current') }), raw)) return null
    const { house, version, savedAt, plan } = v.parse(reply, raw)
    if (version === 0 && plan === null && savedAt === null) return { house, version, savedAt, plan }
    if (!version || !savedAt) throw new Error()
    return { house, version, savedAt, plan: checked(plan) }
  } catch {
    throw new SyncError('invalid')
  }
}
export async function readHistory(base: Head) {
  const weeks: Snapshot[] = []
  while (true) {
    const raw = await call({
      action: 'history',
      house: base.house,
      version: base.version,
      offset: weeks.length,
    })
    const page = v.safeParse(v.strictObject({ status: v.literal('history'), weeks: historySchema }), raw)
    if (!page.success || page.output.weeks.length > 24) throw new SyncError('invalid')
    weeks.push(...page.output.weeks)
    if (page.output.weeks.length < 24) return weeks
  }
}
export async function readCloud(known?: Head, watch?: AbortSignal) {
  const result =
    watch && known
      ? await request({ action: 'watch', house: known.house, version: known.version }, watch)
      : await request({
          action: 'read',
          known: known ? { house: known.house, version: known.version } : null,
        })
  if (!result && !known) throw new SyncError('invalid')
  if (known && result && result.house !== known.house) throw new SyncError('denied')
  if (known && result && result.version < known.version) throw new SyncError('invalid')
  return result ?? known!
}

// Only single grocery edits can merge with a different item's concurrent edit.
// Clear-all, plan changes and reviewed imports require the exact generation.
export function singleCheck(before: Shopping, after: Shopping) {
  const changes = []
  for (const week of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const from = before[week] ?? {},
      to = after[week] ?? {}
    for (const food of new Set([...Object.keys(from), ...Object.keys(to)])) {
      if (from[food] && to[food] && equalPurchase(from[food], to[food])) continue
      changes.push({ week, food, purchase: to[food] ?? null })
    }
  }
  return changes.length === 1 ? changes[0] : null
}

export async function writeCloud(
  base: Head,
  next: LocalPlan,
  shoppingOnly = false,
  adult = false,
  restore = false,
): Promise<Published> {
  const { house, version } = base
  const item = shoppingOnly && base.plan && singleCheck(base.plan.shopping, next.shopping)
  const result = await request(
    item
      ? { action: 'check', house, version, item, catalog: sha256 }
      : {
          action: adult ? 'edit' : 'save',
          house,
          version,
          ...(next.history?.length || restore ? { weeks: next.history ?? [] } : {}),
          ...(restore && !adult ? { restore: true } : {}),
          plan: recordFor(
            { ...next, history: undefined },
            Math.max(base.plan?.revision ?? 0, next.revision) + 1,
          ),
        },
  )
  if (!result?.plan || result.house !== house || result.version < version) throw new SyncError('invalid')
  return { ...result, plan: result.plan }
}
