import * as v from 'valibot'
import { catalog } from '../domain/catalog/generated'
import type { Amount, Food, Grocery } from '../domain/nutrition/types'
import { exact, q, rounded } from '../domain/nutrition/exact'
import { food } from './sample'
import type { PlannedWeek } from './calendar'
import { date } from '../domain/nutrition/schedule'
import type { Product } from '../../server/kroger-api'

export const methods = { instore: 'In store', curbside: 'Pickup', delivery: 'Delivery' }
export type { Product, Location, Method } from '../../server/kroger-api'
export type Quotes = Record<string, Product>
const factors = {
  g: '1',
  kg: '1000',
  oz: '28.349523125',
  lb: '453.59237',
  tsp: '1',
  'fl oz': '6',
  // US customary teaspoon = 4.92892159375 mL.
  mL: '3200000000/15772549100',
  L: '3200000000000/15772549100',
  each: '1',
  slice: '1',
}
export type Unit = keyof typeof factors
export function units(id: string): Unit[] {
  const base = food(id).unit
  if (base === 'oz' || base === 'g')
    return base === 'oz' ? ['oz', 'lb', 'g', 'kg'] : ['g', 'oz', 'lb', 'kg']
  if (base === 'tsp') return ['tsp', 'fl oz', 'mL', 'L']
  return [base as Unit]
}

const cents = v.pipe(v.number(), v.safeInteger(), v.minValue(1), v.maxValue(99999999))
const offerFields = {
  estimated: v.optional(v.boolean()),
  size: v.pipe(
    v.string(),
    v.regex(/^\d{1,5}(\.\d{1,3})?$/),
    v.check((s) => Number(s) > 0),
  ),
  unit: v.picklist(Object.keys(factors) as Unit[]),
  basis: v.picklist(['pack', 'bulk']),
}
const offerSchema = v.variant('source', [
  v.strictObject({
    ...offerFields,
    source: v.literal('manual'),
    price: cents,
    label: v.pipe(v.string(), v.maxLength(72)),
  }),
  v.strictObject({
    ...offerFields,
    source: v.literal('kroger'),
    product: v.pipe(v.string(), v.regex(/^\d{13}$/)),
  }),
])
export type Offer = v.InferOutput<typeof offerSchema>
const storeKey = v.pipe(v.string(), v.regex(/^(manual|\d{8}-(instore|curbside|delivery))$/))
export const pricingSchema = v.strictObject({
  store: v.pipe(v.string(), v.regex(/^(manual|\d{8})$/)),
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(40)),
  method: v.picklist(['instore', 'curbside', 'delivery']),
  promo: v.boolean(),
  budget: v.nullable(cents),
  weeks: v.record(
    v.pipe(
      v.string(),
      v.check((iso) => date(iso).dayOfWeek === 7),
    ),
    cents,
  ),
  offers: v.record(storeKey, v.record(v.picklist(Object.keys(catalog.ingredients)), offerSchema)),
})
export type Pricing = v.InferOutput<typeof pricingSchema>
export const defaultPricing: Pricing = {
  store: 'manual',
  name: 'My store',
  method: 'instore',
  promo: false,
  budget: null,
  weeks: {},
  offers: {},
}
export function shop(p: Pricing) {
  return p.store === 'manual' ? 'manual' : p.store + '-' + p.method
}
export function offerFor(p: Pricing | undefined, id: string) {
  return p?.offers[shop(p)]?.[id]
}
export function updateOffer(p: Pricing, id: string, offer?: Offer): Pricing {
  const key = shop(p)
  const items = { ...p.offers[key] }
  if (offer) items[id] = offer
  else delete items[id]
  return { ...p, offers: { ...p.offers, [key]: items } }
}
export function validatePrices(p: Pricing) {
  for (const [key, items] of Object.entries(p.offers)) {
    for (const [id, item] of Object.entries(items)) {
      if (!units(id).includes(item.unit) || (key === 'manual' && item.source === 'kroger'))
        throw new Error('Choose a compatible store and unit.')
      if (['each', 'slice'].includes(item.unit) && !Number.isInteger(Number(item.size)))
        throw new Error('Enter a whole number of items.')
    }
  }
}
export function dollars(text: string) {
  const clean = text.trim()
  if (!/^(?:\d{1,6}(?:\.\d{0,2})?|\.\d{1,2})$/.test(clean))
    throw new Error('Enter a dollar amount with up to two decimal places.')
  const value = Math.round(Number(clean) * 100)
  if (!value) throw new Error('Enter an amount greater than zero.')
  return value
}
export const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
export const priceText = (value?: number | null) => (value == null ? '' : (value / 100).toFixed(2))

function factor(unit: Unit) {
  return q(factors[unit])
}
// One fixed package, or the amount covered by a variable-weight unit price,
// expressed in the same units as the planner's raw/cooked/drained requirement.
export function unitAmount(id: string, item: Offer) {
  return q(item.size)
    .mul(factor(item.unit))
    .div(factor(food(id).unit as Unit))
}
export function packageSize(id: string, offer?: Offer): Amount | null {
  const f: Food = food(id)
  return !offer ? (f.pack ?? null) : offer.basis === 'pack' ? exact(unitAmount(id, offer)) : null
}
export function buyAmount(required: Amount, pack: Amount | null) {
  return pack === null ? required : exact(q(required).div(pack).ceil().mul(pack))
}
export function quoteKey(p: Pricing, product: string) {
  return shop(p) + '/' + product
}
export function effectivePrice(item: Product, promo: boolean) {
  if (!item.available || item.stock === 'TEMPORARILY_OUT_OF_STOCK') return null
  if (promo && item.promo && (item.regular === null || item.promo < item.regular)) return item.promo
  return item.regular
}
export function linePrice(id: string, row: Grocery, p: Pricing, quotes: Quotes, now = Date.now()) {
  const offer = offerFor(p, id)
  if (!offer) return
  const product = offer.source === 'kroger' ? quotes[quoteKey(p, offer.product)] : undefined
  const live = product && product.expires > now ? product : undefined
  const price = offer.source === 'manual' ? offer.price : live ? effectivePrice(live, p.promo) : null
  const count = q(row.required).div(unitAmount(id, offer))
  const billed = offer.basis === 'pack' ? count.ceil() : count
  const amount = price == null ? null : rounded(billed.mul(price))
  const sale = !!live && price != null && price === live.promo && price !== live.regular
  return { offer, live, price, amount, sale, count: billed.valueOf() }
}
export function basket(data: PlannedWeek, p: Pricing, quotes: Quotes, now = Date.now()) {
  const keys = Object.keys(data.groceries)
  const lines = Object.fromEntries(
    keys.map((id) => [id, linePrice(id, data.groceries[id], p, quotes, now)]),
  )
  const known = keys.filter((id) => lines[id]?.amount != null)
  const subtotal = known.reduce((total, id) => total + lines[id]!.amount!, 0)
  const budget = p.weeks[data.week.week_start] ?? p.budget
  return {
    lines,
    subtotal,
    budget,
    known: known.length,
    total: keys.length,
    complete: known.length === keys.length,
  }
}

type Size = { size: string; unit: Unit }
export type PriceSize = Size & { basis: Offer['basis']; estimated?: boolean }
const aliases: Record<string, Unit> = {
  g: 'g',
  grm: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kgm: 'kg',
  oz: 'oz',
  onz: 'oz',
  ounce: 'oz',
  ounces: 'oz',
  lb: 'lb',
  lbs: 'lb',
  lbr: 'lb',
  pound: 'lb',
  pounds: 'lb',
  floz: 'fl oz',
  flounce: 'fl oz',
  flounces: 'fl oz',
  fluidounce: 'fl oz',
  fluidounces: 'fl oz',
  ml: 'mL',
  mlt: 'mL',
  l: 'L',
  ltr: 'L',
  liter: 'L',
  liters: 'L',
  tsp: 'tsp',
  ct: 'each',
  count: 'each',
  ea: 'each',
  each: 'each',
  pc: 'each',
  pcs: 'each',
  slice: 'slice',
  slices: 'slice',
}
function parsedSize(label: string): Size | undefined {
  const clean = label
    .trim()
    .toLowerCase()
    .replace(/^net\s*(?:wt|weight)\.?\s*/, '')
    .replace(/\.(?!\d)/g, '')
  const match = clean.match(/^(\d{1,5}(?:\.\d{1,3})?)\s*([a-z ]+)$/)
  if (!match || !Number(match[1])) return
  const name = match[2].replaceAll(' ', '')
  if (name === 'dozen' || name === 'doz') return scale({ unit: 'each', size: '12' }, Number(match[1]))
  const unit = aliases[name]
  if (!unit || (['each', 'slice'].includes(unit) && !Number.isInteger(Number(match[1])))) return
  return { unit, size: String(Number(match[1])) }
}
function scale(value: Size | undefined, count: number): Size | undefined {
  if (!value || count <= 0) return
  const n = Number(value.size) * count
  if (n > 99999 || (value.unit === 'each' && !Number.isInteger(n))) return
  return { unit: value.unit, size: String(Number(n.toFixed(3))) }
}
// A "12 ct / 24 oz" egg carton lists two measures for the same pack.
// Only multiply explicitly repeated units, e.g. "4 x 5.3 oz" or "5.3 oz, 4 pack".
function labelSizes(label: string): Size[] {
  const clean = label.toLowerCase().trim()
  const leading = clean.match(/^(\d{1,3})\s*(?:x|×|(?:pk|pack)\s*\/)\s*(.+)$/)
  const trailing = clean.match(/^(.+?)[,. ]+\s*(\d{1,3})\s*(?:pack|pk)$/)
  if (leading || trailing) {
    const total = scale(parsedSize(leading?.[2] ?? trailing![1]), Number(leading?.[1] ?? trailing![2]))
    return total ? [total] : []
  }
  const parts = clean.replace(/\(([^)]+)\)$/, '/$1').split('/')
  if (parts.length > 2) return []
  const sizes = parts.map(parsedSize)
  if (sizes.some((s) => !s)) return []
  const [a, b] = sizes as Size[]
  if (b && a.unit === b.unit) return []
  // A mass and a count can coexist. For equivalent units on the same
  // label, allow small rounding differences but never choose between
  // conflicting quantities on the shopper's behalf.
  if (
    b &&
    [
      ['g', 'kg', 'oz', 'lb'],
      ['tsp', 'fl oz', 'mL', 'L'],
    ].some((group) => group.includes(a.unit) && group.includes(b.unit))
  ) {
    const first = q(a.size).mul(factors[a.unit]),
      second = q(b.size).mul(factors[b.unit])
    if (
      first
        .sub(second)
        .abs()
        .gt((first.gt(second) ? first : second).mul('0.02'))
    )
      return []
  }
  return sizes as Size[]
}
export function suggestedSize(id: string, p: Product) {
  const f: Food = food(id)
  if (['cooked', 'drained'].includes(f.state) && !f.yield) return
  if (p.soldBy === 'weight') return
  return labelSizes(p.size).find((s) => units(id).includes(s.unit))
}

// Approximate usable grams per medium piece. Used only for shopping, never
// to change a recipe or plate. Sources and assumptions are in web/README.md.
const pieceGrams: Record<string, number> = {
  avocado: 150,
  pepper: 148,
  cucumber: 297,
  tomato: 148,
  onion: 148,
  potato: 148,
  zucchini: 196,
  orange: 154,
  pear: 166,
  garlic: 60,
  lemon: 50,
}
export function pieceSize(id: string, count = 1): PriceSize | undefined {
  const grams = pieceGrams[id]
  if (!grams || !Number.isInteger(count) || count < 1 || count > 99) return
  return { size: String(grams * count), unit: 'g', basis: 'pack', estimated: true }
}
export function priceSize(id: string, p: Product): PriceSize | undefined {
  const f: Food = food(id)
  const sizes = labelSizes(p.size)
  if (p.soldBy === 'weight') {
    if (id === 'banana') return { basis: 'bulk', unit: 'each', size: '4', estimated: true }
    if (units(id).includes('lb') && (f.yield || f.state === 'raw' || f.state === 'as sold')) {
      return { basis: 'bulk', unit: 'lb', size: '1' }
    }
    return
  }
  const exactSize = suggestedSize(id, p)
  if (exactSize) return { ...exactSize, basis: 'pack' }
  const count = sizes.find((s) => s.unit === 'each')
  if (count && f.unit === 'g') return pieceSize(id, Number(count.size))
  if (id === 'blueberries' && /^1\s*(pt|pint)$/i.test(p.size.trim()))
    return { basis: 'pack', size: '12', unit: 'oz', estimated: true }
  if (id === 'bread' || id === 'pita') {
    const mass = sizes.find((s) => ['g', 'kg', 'lb', 'oz'].includes(s.unit))
    if (mass) {
      const pieces = Math.round(q(mass.size).mul(factor(mass.unit)).div(f.gPerUnit).valueOf())
      if (pieces > 0 && pieces < 100)
        return {
          size: String(pieces),
          unit: id === 'bread' ? 'slice' : 'each',
          basis: 'pack',
          estimated: true,
        }
    }
  }
}
export function sizeChoices(id: string, product?: Product): Array<{ label: string; value: PriceSize }> {
  const f: Food = food(id)
  const result: Array<{ label: string; value: PriceSize }> = []
  if (!f.yield && (f.state === 'cooked' || f.state === 'drained')) {
    if (product && f.state === 'cooked') {
      const weight = labelSizes(product.size).find((s) => units(id).includes(s.unit))
      if (weight)
        result.push({
          label: 'Already cooked · ' + weight.size + ' ' + weight.unit,
          value: { ...weight, basis: 'pack' },
        })
    }
    if (f.pack)
      result.push({
        label: 'Use ' + f.pack + ' g ' + f.state,
        value: { size: String(f.pack), unit: 'g', basis: 'pack', estimated: true },
      })
  } else {
    if (units(id).includes('lb'))
      result.push({ label: 'Per pound', value: { size: '1', unit: 'lb', basis: 'bulk' } })
    const piece = pieceSize(id)
    if (piece) result.push({ label: 'Per piece · ≈' + piece.size + ' g', value: piece })
    if (f.unit === 'each') result.push({ label: 'Each', value: { size: '1', unit: 'each', basis: 'pack' } })
    if (id === 'egg') result.push({ label: 'Dozen', value: { size: '12', unit: 'each', basis: 'pack' } })
  }
  return result
}
