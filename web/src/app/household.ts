import { recipeKey } from '../domain/catalog/library'
import * as v from 'valibot'
import { catalog } from '../domain/catalog/generated'
import { q, exact } from '../domain/nutrition/exact'
import { date } from '../domain/nutrition/schedule'
import { estimate, floors } from '../domain/nutrition/tdee'
import type { Member } from '../domain/nutrition/types'
import { type Adult, weekdays } from './sample'

export const tags: Record<string, string> = {
  egg: 'Egg',
  fish: 'Fish',
  milk: 'Milk',
  sesame: 'Sesame',
  shellfish: 'Shellfish',
  tree_nuts: 'Tree nuts',
  wheat: 'Wheat',
}
export const zones = Array.from(
  new Set(['UTC', 'America/Chicago', ...Intl.supportedValuesOf('timeZone')]),
).sort()
const weekday = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(6))
const title = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(32))
const numberText = v.pipe(v.string(), v.maxLength(16))
export const routineSchema = v.strictObject({
  daily_18_6: v.boolean(),
  window_start: v.pipe(v.string(), v.regex(/^(?:(?:0\d|1[0-7]):(?:00|30)|18:00)$/)),
  fast: v.nullable(weekday),
  feast: v.nullable(weekday),
  refeed: v.nullable(weekday),
  lastRefeed: v.optional(weekday),
  breakfast: v.optional(
    v.strictObject({
      recipe: recipeKey,
      time: v.pipe(v.string(), v.regex(/^(?:[01]\d|2[0-3]):(?:00|30)$/)),
      quarters: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(4)),
    }),
  ),
  lastFast: weekday,
  lastFeast: weekday,
})
export const adultKey = v.pipe(v.string(), v.regex(/^(?:A|B|adult-[a-f0-9]+)$/))
const exclusions = v.array(v.picklist([...Object.keys(catalog.ingredients), ...Object.keys(tags)]))
const dinerSchema = v.strictObject({
  name: title,
  kind: v.picklist(['adult', 'child']),
  ageBand: v.nullable(v.picklist(['1-2', '3-5', '6-12', '13-17'])),
  quarters: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(8)),
  slots: v.pipe(
    v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2))),
    v.minLength(1),
    v.maxLength(3),
  ),
  exclude: exclusions,
})
const profileSchema = v.strictObject({
  // Random profile provenance, never an Auth ID or a credential. It travels
  // with a person's data through backup remapping and setup drafts.
  personKey: v.optional(v.pipe(v.string(), v.uuid())),
  name: title,
  source: v.picklist(['known', 'estimate']),
  units: v.picklist(['us', 'metric']),
  equation: v.picklist(['female', 'male']),
  age: numberText,
  weight: numberText,
  height: numberText,
  activity: v.picklist(['1.2', '1.375', '1.55', '1.725']),
  maintenance: numberText,
  average: numberText,
  rate: numberText,
  rateUnits: v.optional(v.picklist(['us', 'metric'])),
  goal: v.picklist(['manual_average', 'loss_rate', 'maintain', 'gain_rate']),
  target: v.optional(numberText, ''),
  adjustments: v.optional(v.record(v.string(), v.pipe(v.number(), v.safeInteger())), () => ({})),
  proteinMode: v.picklist(['grams', 'weight']),
  protein: numberText,
  goalWeight: numberText,
  factor: numberText,
  fiber: numberText,
  exclude: exclusions,
  limits: v.optional(v.strictObject({ enabled: v.boolean(), meal: numberText, snack: numberText })),
  routine: routineSchema,
})
export const homeSchema = v.strictObject({
  name: title,
  zone: v.picklist(zones),
  lead: adultKey,
  bagging: v.picklist(['individual', 'shared_dinner']),
  sharing: v.picklist(['household', 'dinner_only', 'independent']),
  offset: v.picklist([0, 1, 2]),
  profiles: v.record(adultKey, profileSchema),
  family: v.optional(v.record(v.pipe(v.string(), v.regex(/^family-[a-f0-9]+$/)), dinerSchema), () => ({})),
})
export type Routine = v.InferOutput<typeof routineSchema>
export type Profile = v.InferOutput<typeof profileSchema>
export type Home = v.InferOutput<typeof homeSchema>
export type Exceptions = Record<string, Partial<Record<Adult, Routine>>>
export type Names = Record<Adult, string>
export function namesOf(home: Home): Names {
  return Object.fromEntries(Object.entries(home.profiles).map(([id, p]) => [id, p.name]))
}

function profile(id: Adult): Profile {
  const first = id === 'A'
  return {
    name: 'Adult ' + id,
    source: 'known',
    units: 'us',
    equation: first ? 'female' : 'male',
    age: '',
    weight: '',
    height: '',
    activity: '1.375',
    maintenance: first ? '2450' : '2900',
    goal: 'manual_average',
    average: first ? '1700' : '2200',
    rate: '',
    target: '',
    adjustments: {},
    proteinMode: 'grams',
    protein: first ? '110' : '126',
    goalWeight: '',
    factor: '',
    fiber: '25',
    exclude: [],
    routine: {
      daily_18_6: true,
      window_start: '12:00',
      fast: first ? 1 : null,
      feast: 6,
      refeed: 2,
      lastFast: 1,
      lastFeast: 6,
    },
  }
}
export function newId(prefix: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return prefix + '-' + Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('')
}

export function newProfile(name: string): Profile {
  const p = profile('B')
  return { ...p, name, routine: { ...p.routine, daily_18_6: false, refeed: null, lastRefeed: 2 } }
}
export const sampleHome: Home = {
  name: 'Our household',
  zone: 'America/Chicago',
  lead: 'A',
  bagging: 'shared_dinner',
  sharing: 'household',
  offset: 1,
  profiles: { A: profile('A'), B: profile('B') },
  family: {},
}

export function scheduleFields(r: Routine) {
  const { fast, feast, refeed, daily_18_6, window_start } = r
  const active = [fast, feast, refeed].filter((d): d is number => d !== null)
  const duplicate = active.find((d, i) => active.indexOf(d) !== i)
  if (duplicate !== undefined)
    throw new Error(
      weekdays[duplicate] + ' has two roles. Choose different days for the fast, feast and refeed.',
    )
  if (refeed !== null && r.breakfast && r.breakfast.time >= (daily_18_6 ? window_start : '12:00'))
    throw Error('Choose a breakfast time before Meal 1 or turn off refeed breakfast.')
  return { fast, feast, refeed, daily_18_6, window_start, breakfast: r.breakfast }
}

function numeric(value: string, label: string, zero = false) {
  if (!/^\d{1,6}(?:\.\d{1,4})?$/.test(value) || (!zero && Number(value) === 0))
    throw new Error(
      'Enter ' +
        (zero ? 'a nonnegative' : 'a positive') +
        ' number for ' +
        label +
        ' with up to four decimal places.',
    )
  return value
}

export const goalNames = {
  loss_rate: 'Lose',
  maintain: 'Maintain',
  gain_rate: 'Gain',
  manual_average: 'Custom',
}
export const kgPerLb = '0.45359237'
export function pounds(value: string, units: Profile['units']) {
  return units === 'metric' ? q(value).div(kgPerLb) : q(value)
}

// Keep the original rate when switching display units so the same goal
// compares exactly against previous weigh-ins.
export function displayRate(p: Profile) {
  if (!p.rateUnits || p.rateUnits === p.units || !p.rate || !Number.isFinite(Number(p.rate))) return p.rate
  const scale = Number(kgPerLb)
  return String(Number((Number(p.rate) * (p.units === 'metric' ? scale : 1 / scale)).toFixed(4)))
}

export function weeklyLoss(p: Profile) {
  if (p.goal === 'manual_average') return null
  if (p.goal === 'maintain') return 0
  if (!/^\d{1,5}(?:\.\d{1,8})?$/.test(p.rate) || !Number(p.rate))
    throw new Error('Enter a positive weekly change or choose Maintain.')
  const change = pounds(p.rate, p.rateUnits ?? p.units)
  return exact(p.goal === 'gain_rate' ? change.neg() : change)
}

export function adjustment(p: Profile, weekStart?: string) {
  const latest = Object.keys(p.adjustments)
    .filter((k) => !weekStart || k <= weekStart)
    .sort()
    .at(-1)
  return latest ? p.adjustments[latest] : 0
}

// Only the active fields go to the solver. Switching modes should retain the
// other inputs without letting them affect the current target.
export function asMember(p: Profile, mode: Member['mode'] = 'household', weekStart?: string): Member {
  if (!p.name.trim()) throw new Error('Enter a name for this adult.')
  const fields: Member = {
    mode,
    exclude: p.exclude,
    ...scheduleFields(p.routine),
    protein:
      p.proteinMode === 'grams'
        ? numeric(p.protein, 'protein', true)
        : {
            goal_weight_lb: numeric(p.goalWeight, 'goal weight'),
            grams_per_lb: numeric(p.factor, 'grams per pound'),
          },
    fiber: numeric(p.fiber, 'fiber', true),
  }
  if (p.limits?.enabled) {
    if (![p.limits.meal, p.limits.snack].every((n) => /^[1-9]\d{0,4}$/.test(n)))
      throw Error('Enter positive whole calories for each meal and snack limit.')
    fields.limits = { meal: Number(p.limits.meal), snack: Number(p.limits.snack) }
  }
  if (p.source === 'known') {
    fields.tdee = numeric(p.maintenance, 'maintenance calories')
    if (p.weight) fields.starting_weight_lb = exact(pounds(numeric(p.weight, 'starting weight'), p.units))
  } else {
    if (!/^\d+$/.test(p.age) || Number(p.age) < 18)
      throw new Error('Enter an adult age of at least 18 years.')
    const weight = numeric(p.weight, 'current weight'),
      height = numeric(p.height, 'height')
    fields.biometrics = {
      age: p.age,
      equation: p.equation,
      activity: p.activity,
      ...(p.units === 'us'
        ? { weight_lb: weight, height_in: height }
        : { weight_kg: weight, height_cm: height }),
    }
  }
  if (p.source === 'estimate' || p.goal !== 'manual_average') fields.goal_mode = p.goal
  if (p.target) {
    const target = Number(numeric(p.target, 'target weight'))
    if (p.weight) {
      const current = Number(numeric(p.weight, 'current weight'))
      if (p.goal === 'manual_average' && target < current) fields.lower_weight_target = true
      if (p.goal === 'loss_rate' && target >= current)
        throw new Error('Choose a target below your starting weight to lose.')
      if (p.goal === 'gain_rate' && target <= current)
        throw new Error('Choose a target above your starting weight to gain.')
    }
  }
  if (p.goal === 'manual_average') fields.average = numeric(p.average, 'daily calories')
  if (p.goal === 'loss_rate') fields.loss_lb_per_week = weeklyLoss(p)!
  if (p.goal === 'gain_rate') fields.gain_lb_per_week = exact(q(weeklyLoss(p)!).neg())
  for (const iso of Object.keys(p.adjustments))
    if (date(iso).dayOfWeek !== 7) throw new Error('Invalid adjustment date.')
  const offset = adjustment(p, weekStart)
  if (offset) fields.adjustment_kcal = offset
  return fields
}

export function profilePreview(p: Profile) {
  try {
    const person = asMember(p)
    return { energy: estimate(person), ...floors(person) }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Check the profile values.'
    return {
      error:
        message === 'NONPOSITIVE_BUDGET'
          ? 'This goal leaves no weekly calories. Review the requested loss.'
          : /^[A-Z_]+$/.test(message)
            ? 'Check the measurements and targets for this adult.'
            : message,
    }
  }
}

export function validateHome(home: Home) {
  if (!home.name.trim()) throw new Error('Enter a household name.')
  if (!Object.hasOwn(home.profiles, home.lead)) throw new Error('Choose a menu lead with an adult plan.')
  const people = [...Object.values(home.profiles), ...Object.values(home.family)]
  const names = people.map((p) => p.name.trim().toLowerCase())
  if (names.some((n) => !n)) throw new Error('Enter a name for each person.')
  if (new Set(names).size !== names.length) throw new Error('Use different display names for everyone.')
  for (const d of Object.values(home.family)) {
    const error = dinerError(d)
    if (error) throw new Error(d.name + ' · ' + error)
  }
  for (const id of Object.keys(home.profiles)) {
    const profile = home.profiles[id]
    const result = profilePreview(profile)
    if (result.error) throw new Error((profile.name || 'Adult ' + id) + ' · ' + result.error)
  }
  return v.parse(homeSchema, home)
}
export function dinerError(d: Home['family'][string]) {
  if (!d.name.trim()) return 'Enter a display name.'
  if (d.kind === 'child' && !d.ageBand) return 'Select an age group for the serving guide.'
  if (d.kind === 'adult' && d.ageBand) return 'Adult portions do not use a child age group.'
  if (!d.quarters) return 'Choose how much to include in the batch.'
  if (!d.slots.length || new Set(d.slots).size !== d.slots.length) return 'Select at least one shared meal.'
}
