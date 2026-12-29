import { dishes, latest, librarySchema, recipeKey, numberOf, rootOf } from '../domain/catalog/library'
import { historySchema, type Snapshot } from './history'
import * as v from 'valibot'
import { initialSettings, rotation, type Settings } from '../app/calendar'
import { adultKey, homeSchema, routineSchema, scheduleFields, validateHome } from '../app/household'
import { journalSchema, type Journal } from '../app/progress'
import { shoppingSchema, sunday, type Shopping } from '../app/kitchen'
import { sha256 } from '../domain/catalog/generated'
import { storedCatalog } from '../domain/catalog/compatibility'
import { date } from '../domain/nutrition/schedule'
import { offerFor, pricingSchema, validatePrices, type Pricing } from '../app/pricing'

export const recordVersion = 6
const menuEntry = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(rotation.length - 1))
const menu = v.pipe(v.array(menuEntry), v.length(rotation.length))
const generated = v.record(
  v.pipe(v.string(), v.regex(/^(?:r(?:[0-9]|1[0-9]|20)|\d{4}-\d\d-\d\d)$/)),
  v.strictObject({
    rows: v.record(
      v.union([v.literal('household'), adultKey]),
      v.strictTuple([recipeKey, recipeKey, recipeKey]),
    ),
    extra: v.record(adultKey, v.picklist([0, 1])),
  }),
)
const draftSchema = v.strictObject({ home: homeSchema, menu, generated: v.optional(generated) })
const swaps = v.array(
  v.strictObject({
    day: v.pipe(v.string(), v.regex(/^\d{4}-\d\d-\d\d$/)),
    source: v.union([v.literal('household'), adultKey]),
    slot: v.picklist([0, 1, 2]),
    recipe: recipeKey,
  }),
)
const recordSchema = v.strictObject({
  erasure: v.optional(v.pipe(v.string(), v.uuid())),
  version: v.picklist([1, 2, 3, 4, 5, recordVersion]),
  history: v.optional(historySchema),
  pricing: v.optional(pricingSchema),
  shopping: v.optional(shoppingSchema, () => ({})),
  journals: v.optional(v.record(adultKey, journalSchema), () => ({})),
  catalog: storedCatalog,
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  configured: v.boolean(),
  draft: v.optional(draftSchema),
  settings: v.strictObject({
    library: v.optional(librarySchema),
    home: homeSchema,
    menu,
    swaps: v.optional(swaps),
    generated: v.optional(generated),
    baggingByWeek: v.optional(v.record(sunday, v.picklist(['shared_dinner', 'individual']))),
    exceptions: v.record(
      v.pipe(v.string(), v.regex(/^\d{4}-\d\d-\d\d$/)),
      v.record(adultKey, routineSchema),
    ),
  }),
})
export type LocalPlan = {
  erasure?: string
  history?: Snapshot[]
  pricing?: Pricing
  shopping: Shopping
  journals: Record<string, Journal>
  revision: number
  configured: boolean
  settings: Settings
  draft?: v.InferOutput<typeof draftSchema>
}
export const sample: LocalPlan = {
  shopping: {},
  journals: {},
  revision: 0,
  configured: false,
  settings: initialSettings,
}

export function checked(value: unknown, allowSample = false) {
  const plan = v.parse(recordSchema, value)
  if (plan.pricing) {
    validatePrices(plan.pricing)
    // Existing checkmarks predate stored product labels. Capture the current
    // label when reading one so a later product rename is detectable.
    for (const week of Object.values(plan.shopping))
      for (const [id, item] of Object.entries(week)) {
        const offer = offerFor(plan.pricing, id)
        if (
          item.manualLabel === undefined &&
          !item.product &&
          offer?.source === 'manual' &&
          offer.label.trim()
        )
          item.manualLabel = offer.label.trim()
      }
  }
  if (plan.history?.some((row) => row.revision > plan.revision))
    throw new Error('Unknown historical revision')
  if (!plan.revision && (!allowSample || plan.configured)) throw new Error('Invalid revision')
  if (plan.version < 3) {
    for (const home of [plan.settings.home, plan.draft?.home]) {
      if (!home) continue
      for (const p of Object.values(home.profiles)) {
        if (p.goal === 'loss_rate' && Number(p.rate) === 0 && p.rate !== '') p.goal = 'maintain'
        if (p.units === 'metric' && p.rate) p.rateUnits = 'us'
      }
    }
  }
  for (const [id, log] of Object.entries(plan.journals)) {
    if (!plan.configured || !Object.hasOwn(plan.settings.home.profiles, id))
      throw new Error('Unknown adult')
    for (const [iso, entry] of Object.entries(log)) {
      date(iso)
      if (entry.weightLb === null && (entry.goalLoss !== null || entry.intake.status === 'untracked'))
        throw new Error('Invalid log')
    }
  }
  const lib = plan.settings.library
  const recipes = dishes(lib?.editions)
  const routines = [
    ...Object.values(plan.settings.home.profiles),
    ...Object.values(plan.draft?.home.profiles ?? {}),
  ].map((p) => p.routine)
  for (const entries of Object.values(plan.settings.exceptions))
    for (const routine of Object.values(entries)) if (routine) routines.push(routine)
  for (const routine of routines)
    if (routine.breakfast && !(recipes[routine.breakfast.recipe]?.slot < 2))
      throw Error('Missing breakfast recipe')
  if (lib) {
    const active = latest(lib.editions)
    for (const key of Object.keys(lib.editions)) {
      const n = numberOf(key)
      if (n > 1 && !lib.editions[rootOf(key) + '-v' + (n - 1)])
        throw Error('Missing previous recipe version')
    }
    for (const [key, scores] of Object.entries(lib.ratings)) {
      if (!recipes[key] && !active.has(key)) throw Error('Missing rated dish')
      for (const id of Object.keys(scores)) {
        if (
          !Object.hasOwn(plan.settings.home.profiles, id) &&
          !Object.hasOwn(plan.settings.home.family, id)
        )
          throw Error('Unknown rating member')
      }
    }
  }
  for (const item of [plan.settings, plan.draft]) {
    if (!item?.generated) continue
    for (const [key, day] of Object.entries(item.generated)) {
      if (!key.startsWith('r')) date(key)
      for (const row of Object.values(day.rows))
        if (row.some((key, i) => recipes[key]?.slot !== i)) throw Error('Unknown recipe or meal slot')
      if (!day.rows.household) throw new Error('Missing household menu')
      for (const id of [...Object.keys(day.rows), ...Object.keys(day.extra)])
        if (id !== 'household' && !Object.hasOwn(item.home.profiles, id))
          throw new Error('Unknown menu member')
    }
  }
  const seen = new Set<string>()
  for (const edit of plan.settings.swaps ?? []) {
    date(edit.day)
    const key = [edit.day, edit.source, edit.slot].join('/')
    if (
      seen.has(key) ||
      recipes[edit.recipe]?.slot !== edit.slot ||
      (edit.source !== 'household' && !Object.hasOwn(plan.settings.home.profiles, edit.source))
    )
      throw new Error('Invalid meal swap')
    seen.add(key)
  }
  validateHome(plan.settings.home)
  if (plan.draft) validateHome(plan.draft.home)
  for (const [iso, people] of Object.entries(plan.settings.exceptions)) {
    if (date(iso).dayOfWeek !== 7) throw new Error('Invalid week start')
    for (const [id, routine] of Object.entries(people)) {
      if (!Object.hasOwn(plan.settings.home.profiles, id)) throw new Error('Unknown household member')
      scheduleFields(routine)
    }
  }
  return plan
}

// Keep the serialized fields explicit. Local adapter state never goes into a snapshot.
export function recordFor(plan: LocalPlan, revision = plan.revision) {
  return checked(
    {
      version: recordVersion,
      erasure: plan.erasure,
      history: plan.history,
      pricing: plan.pricing,
      shopping: plan.shopping,
      journals: plan.journals,
      catalog: sha256,
      revision,
      configured: plan.configured,
      settings: plan.settings,
      draft: plan.draft,
    },
    true,
  )
}
