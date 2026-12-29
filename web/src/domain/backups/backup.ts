import * as v from 'valibot'
import { readableCatalog } from '../catalog/compatibility'
import { q } from '../nutrition/exact'
import type { Food } from '../nutrition/types'
import { checked, recordFor, recordVersion, type LocalPlan } from '../../data/planRecord'
import { mergeHistory, type Snapshot } from '../../data/history'
import { shift } from '../../app/progress'
import { date } from '../nutrition/schedule'
import { food } from '../../app/sample'
import { calendar, householdToday } from '../../app/calendar'
import { reconcile } from '../../app/kitchen'
import { newId, type Home } from '../../app/household'

export const fileLimit = 16 * 1024 * 1024
const format = 'meal-tally-backup'
const envelope = v.strictObject({
  format: v.literal(format),
  version: v.literal(1),
  sensitive: v.literal(true),
  createdAt: v.string(),
  household: v.unknown(),
  checksum: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
})

async function checksum(createdAt: string, household: unknown) {
  if (!globalThis.crypto?.subtle)
    throw new Error('Open Meal Tally on localhost or HTTPS to verify backup files.')
  const bytes = new TextEncoder().encode(JSON.stringify([format, 1, createdAt, household]))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}

export async function exportBackup(plan: LocalPlan, now = new Date()) {
  const household = recordFor(plan)
  const createdAt = now.toISOString()
  const text = JSON.stringify({
    format,
    version: 1,
    sensitive: true,
    createdAt,
    household,
    checksum: await checksum(createdAt, household),
  })
  if (new TextEncoder().encode(text).length > fileLimit)
    throw new Error('This household exceeds the 16 MB backup limit.')
  return { text, filename: 'meal-tally-' + createdAt.slice(0, 19).replaceAll(':', '-') + 'Z.json' }
}

// A pending cloud document only carries the weeks it would have added.
// Preserve all confirmed versions, including concurrent ones. Move new
// snapshots to a free revision if the other writer took the next one.
export function completeDraft(
  draft: LocalPlan,
  base: LocalPlan,
  latest: LocalPlan,
  archive: Snapshot[],
): LocalPlan {
  const baseRevision = base.revision
  if (
    base.erasure !== latest.erasure ||
    !Object.keys(base.settings.home.profiles).some((id) =>
      Object.hasOwn(latest.settings.home.profiles, id),
    ) ||
    latest.revision < baseRevision ||
    draft.revision !== baseRevision
  )
    throw Error('The household changed. Keep this edit separately.')
  const revision = latest.revision + 1
  const pending = (draft.history ?? []).map((row) =>
    row.revision === baseRevision + 1 ? { ...row, revision } : row,
  )
  const history = mergeHistory(archive, pending)
  return { ...draft, revision, history }
}

// JSON.parse keeps only the last occurrence of a key. Scan valid JSON tokens
// alongside it so even escape-equivalent names are checked within each object.
function parse(text: string) {
  if (text.length > fileLimit || new TextEncoder().encode(text).length > fileLimit)
    throw new Error('Choose a backup no larger than 16 MB.')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('This file is incomplete or invalid. Choose a Meal Tally JSON backup.')
  }
  const stack: Set<string>[] = []
  for (const [token, key] of text.matchAll(/("(?:[^"\\]|\\.)*")\s*:?|[{}[\]]/g)) {
    if (key && token.endsWith(':')) {
      const name: string = JSON.parse(key)
      const names = stack.at(-1)!
      if (names.has(name))
        throw new Error('This backup has duplicate fields. Choose the original download.')
      if (['__proto__', 'prototype', 'constructor'].includes(name))
        throw new Error('Unexpected backup field.')
      names.add(name)
    } else if (token === '{' || token === '[') {
      if (stack.length >= 40) throw new Error('This file has too many nested fields.')
      stack.push(new Set())
    } else if (token === '}' || token === ']') stack.pop()
  }
  return parsed
}

function checkValues(plan: LocalPlan, today: string) {
  if (plan.revision >= Number.MAX_SAFE_INTEGER - 1) throw new Error('Invalid household revision.')
  for (const [id, log] of Object.entries(plan.journals)) {
    for (const [day, entry] of Object.entries(log)) {
      if (day < '0001-01-01' || day > today) throw new Error('A daily log is outside the allowed dates.')
      const row = entry.intake
      if (row.status === 'as_planned' && plan.history) {
        const week = plan.history.find(
          (w) => String(w.revision) === row.revision && day >= w.start && day <= shift(w.start, 6),
        )
        if (week && week.people[id]?.days[date(day).dayOfWeek % 7].kcal !== row.kcal)
          throw new Error('Logged calories disagree with the saved week.')
      }
      if (
        row.status === 'as_planned' &&
        (!/^[1-9]\d*$/.test(row.revision) || Number(row.revision) > plan.revision)
      )
        throw new Error('A daily log refers to an unknown plan revision.')
    }
  }
  for (const week of Object.values(plan.shopping)) {
    for (const [id, row] of Object.entries(week)) {
      const f: Food = food(id)
      const amount = q(row.required)
      const pack = row.pack === undefined ? f.pack : row.pack
      const buy = pack == null ? amount : amount.div(pack).ceil().mul(pack)
      if (
        row.unit !== f.unit ||
        row.form !== (f.yield === undefined ? f.state : 'raw') ||
        !buy.equals(row.buy)
      )
        throw new Error('A grocery quantity or unit does not match the catalog.')
    }
  }
}

// Each restored household owns new IDs. Share the mapping with the draft, even
// when the draft adds or removes people, and keep historical intake references.
function remap(plan: LocalPlan, bindings: ReadonlyMap<string, string> = new Map()): LocalPlan {
  const ids = new Map(bindings)
  function id(key: string) {
    if (!ids.has(key)) ids.set(key, newId(key.startsWith('family-') ? 'family' : 'adult'))
    return ids.get(key)!
  }
  function rename<T>(record: Record<string, T>): Record<string, T> {
    return Object.fromEntries(Object.entries(record).map(([key, value]) => [id(key), value]))
  }
  function home(h: Home): Home {
    return { ...h, lead: id(h.lead), profiles: rename(h.profiles), family: rename(h.family) }
  }
  function generated(rows: LocalPlan['settings']['generated']) {
    if (!rows) return
    return Object.fromEntries(
      Object.entries(rows).map(([day, entry]) => {
        const { household, ...personal } = entry.rows
        return [day, { rows: { household, ...rename(personal) }, extra: rename(entry.extra) }]
      }),
    )
  }
  const s = plan.settings
  return {
    ...plan,
    settings: {
      ...s,
      home: home(s.home),
      library: s.library && {
        ...s.library,
        ratings: Object.fromEntries(
          Object.entries(s.library.ratings).map(([key, scores]) => [key, rename(scores)]),
        ),
      },
      generated: generated(s.generated),
      exceptions: Object.fromEntries(
        Object.entries(s.exceptions).map(([day, people]) => [day, rename(people)]),
      ),
      swaps: s.swaps?.map((item) =>
        item.source === 'household' ? item : { ...item, source: id(item.source) },
      ),
    },
    history: plan.history?.map((row) => ({
      ...row,
      people: rename(row.people),
      bags: row.bags.map((b) => ({ ...b, portions: rename(b.portions) })),
    })),
    journals: rename(plan.journals),
    draft: plan.draft && {
      ...plan.draft,
      home: home(plan.draft.home),
      generated: generated(plan.draft.generated),
    },
  }
}

export async function previewBackup(text: string, today?: string) {
  const result = v.safeParse(envelope, parse(text))
  if (!result.success) throw new Error('Choose a supported Meal Tally backup (version 1).')
  const { createdAt, household, checksum: expected } = result.output
  if (!Number.isFinite(Date.parse(createdAt)) || new Date(createdAt).toISOString() !== createdAt)
    throw new Error('This backup has an invalid creation date.')
  if (
    !household ||
    typeof household !== 'object' ||
    !('version' in household) ||
    (household.version !== 5 && household.version !== recordVersion)
  )
    throw new Error('This household uses an unsupported data version.')
  // Verify the checksum against the original document before checked() upgrades it.
  if (!('catalog' in household) || !v.is(readableCatalog, household.catalog))
    throw new Error('The food catalog differs. Open this backup in a matching version of Meal Tally.')
  if (!('journals' in household) || !('shopping' in household))
    throw new Error('This backup is missing household records.')
  if ((await checksum(createdAt, household)) !== expected)
    throw new Error('This backup has been changed or damaged. Choose the original download.')
  let plan: LocalPlan
  try {
    plan = remap(checked(household, true))
  } catch {
    throw new Error('The backup contains an invalid household, date or meal selection.')
  }
  return verify(plan, createdAt, today ?? householdToday(plan.settings.home.zone))
}

// Only the owner's reviewed choices can reuse an existing cloud ID.
// The file contains no account or invitation bindings.
export function bindProfiles(
  preview: BackupPreview,
  required: readonly string[],
  choices: Record<string, string>,
) {
  const ids = new Map<string, string>()
  if (new Set(required).size !== required.length)
    throw Error('Check the account links and reload the preview.')
  for (const target of required) {
    const source = choices[target]
    if (!Object.hasOwn(preview.plan.settings.home.profiles, source) || ids.has(source))
      throw Error('Choose a different adult profile for each linked account and invitation.')
    ids.set(source, target)
  }
  if (!ids.size) return preview
  return verify(remap(preview.plan, ids), preview.createdAt, preview.day)
}

function verify(plan: LocalPlan, createdAt: string, day: string) {
  checkValues(plan, day)
  let dates
  try {
    dates = calendar(day, plan.settings)
  } catch {
    throw new Error('The saved schedule cannot be calculated for the current weeks.')
  }
  if (dates.weeks.some((w) => w.status === 'infeasible' || w.status === 'search_incomplete'))
    throw new Error('The current three weeks cannot be planned with these settings. Choose another backup.')
  if (reconcile(plan.shopping, dates, plan.pricing).changed.length)
    throw new Error('Checked groceries disagree with this plan. Choose a consistent backup.')
  return { createdAt, plan, dates, day }
}
export type BackupPreview = Awaited<ReturnType<typeof previewBackup>>
