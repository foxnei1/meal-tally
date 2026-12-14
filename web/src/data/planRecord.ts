import * as v from 'valibot'
import { initialSettings, rotation, type Settings } from '../app/calendar'
import { adultKey, homeSchema, routineSchema, scheduleFields, validateHome } from '../app/household'
import { journalSchema, type Journal } from '../app/progress'
import { shoppingSchema, sunday, type Shopping } from '../app/kitchen'
import { catalog, sha256, type MealID } from '../domain/catalog/generated'
import { date } from '../domain/nutrition/schedule'
import { pricingSchema, validatePrices, type Pricing } from '../app/pricing'

export const recordVersion = 6
const menuEntry = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(rotation.length - 1))
const menu = v.pipe(v.array(menuEntry), v.length(rotation.length))
const draftSchema = v.strictObject({ home: homeSchema, menu })
const swaps = v.array(
  v.strictObject({
    day: v.pipe(v.string(), v.regex(/^\d{4}-\d\d-\d\d$/)),
    source: v.union([v.literal('household'), adultKey]),
    slot: v.picklist([0, 1, 2]),
    recipe: v.picklist(Object.keys(catalog.meals)),
  }),
)
const recordSchema = v.strictObject({
  version: v.picklist([1, 2, 3, 4, 5, recordVersion]),
  pricing: v.optional(pricingSchema),
  shopping: v.optional(shoppingSchema, () => ({})),
  journals: v.optional(v.record(adultKey, journalSchema), () => ({})),
  catalog: v.literal(sha256),
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  configured: v.boolean(),
  draft: v.optional(draftSchema),
  settings: v.strictObject({
    home: homeSchema,
    menu,
    swaps: v.optional(swaps),
    baggingByWeek: v.optional(v.record(sunday, v.picklist(['shared_dinner', 'individual']))),
    exceptions: v.record(
      v.pipe(v.string(), v.regex(/^\d{4}-\d\d-\d\d$/)),
      v.record(adultKey, routineSchema),
    ),
  }),
})
export type LocalPlan = {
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
  if (plan.pricing) validatePrices(plan.pricing)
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
  const seen = new Set<string>()
  for (const edit of plan.settings.swaps ?? []) {
    date(edit.day)
    const key = [edit.day, edit.source, edit.slot].join('/')
    if (
      seen.has(key) ||
      catalog.meals[edit.recipe as MealID].slot !== edit.slot ||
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
