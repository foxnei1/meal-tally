import { expect, it } from 'vitest'
import {
  basket,
  defaultPricing,
  dollars,
  offerFor,
  priceText,
  quoteKey,
  suggestedSize,
  priceSize,
  sizeChoices,
  unitAmount,
  updateOffer,
  type Product,
  type Offer,
} from './pricing'
import { calendar } from './calendar'
import { itemRows, purchase, reconcile, toggleItem } from './kitchen'
import { previewSwap } from './swaps'
import { exportBackup, previewBackup } from '../domain/backups/backup'
import { recordFor, sample } from '../data/planRecord'
import { createHash } from 'node:crypto'
const today = '2026-06-16'
const dates = calendar(today)
const week = dates.weeks[0]
const pack: Offer = {
  source: 'manual',
  price: 749,
  size: '2',
  unit: 'lb',
  basis: 'pack',
  label: 'Two pounds',
}
const pricing = updateOffer(
  { ...defaultPricing, budget: 12000, weeks: { '2026-06-14': 9000 } },
  'chicken',
  pack,
)
const selected = updateOffer({ ...pricing, store: '01400376' }, 'chicken', {
  source: 'kroger',
  size: '2',
  unit: 'lb',
  basis: 'pack',
  product: '0001111041700',
})
const product: Product = {
  id: '0001111041700',
  size: '2 lbs',
  title: 'Example',
  soldBy: 'unit',
  regular: 749,
  promo: 629,
  stock: 'LOW',
  available: true,
  aisle: '2',
  expires: 5000,
}
const key = quoteKey(selected, product.id)
it('replaces sample rounding with real packs and budgets the whole household across a swap', () => {
  const after = previewSwap(week, { index: 0, source: 'household', day: 3, slot: 2 }, 'greek')
  expect(week.groceries.chicken.buy).toBe(52)
  expect(purchase('chicken', week.groceries.chicken, pricing).buy).toBe(64)
  expect(itemRows(week, '', pricing).find((r) => r.id === 'chicken')).toMatchObject({
    amount: '64 oz',
    details: expect.stringContaining('2 × 2 lb'),
  })
  expect(basket(week, pricing, {})).toMatchObject({
    subtotal: 1498,
    budget: 9000,
    known: 1,
    complete: false,
  })
  expect(basket(after, pricing, {}).subtotal).toBe(2247)
  expect(basket(dates.weeks[1], pricing, {}).budget).toBe(12000)
  const smaller = updateOffer(pricing, 'chicken', { ...pack, size: '51', unit: 'oz' })
  expect(purchase('chicken', week.groceries.chicken, smaller).buy).toBe(51)
  expect(itemRows(week, 'A', pricing)).toEqual(itemRows(week, 'A'))
})
it('prices variable weights to the nearest cent and checks quantity changes separately from price changes', () => {
  const bulk = updateOffer(pricing, 'chicken', { ...pack, basis: 'bulk', size: '1', price: 399 })
  expect(basket(week, bulk, {}).subtotal).toBe(1259)
  expect(unitAmount('chicken', pack).equals(32)).toBe(true)
  expect(unitAmount('oil', { ...pack, unit: 'fl oz' }).equals(12)).toBe(true)
  expect(
    unitAmount('oil', { ...pack, unit: 'mL', size: '1000' }).equals(
      unitAmount('oil', { ...pack, unit: 'L', size: '1' }),
    ),
  ).toBe(true)
  const shopping = toggleItem({}, week, 'chicken', true, pricing)
  expect(reconcile(shopping, dates, bulk).changed.map((r) => r.id)).toEqual(['chicken'])
  expect(reconcile(shopping, dates, updateOffer(pricing, 'chicken', { ...pack, price: 100 })).next).toEqual(
    shopping,
  )
  expect(reconcile(shopping, dates, selected).changed).toHaveLength(1)
  const replaced = updateOffer(pricing, 'chicken', { ...pack, label: 'Different product' })
  expect(reconcile(shopping, dates, replaced).changed).toHaveLength(1)
  const old = structuredClone(shopping)
  delete old[week.week.week_start].chicken.manualLabel
  expect(recordFor({ ...sample, shopping: old, pricing }, 1).shopping).toEqual(shopping)
  expect(basket(week, updateOffer(pricing, 'chicken'), {}).known).toBe(0)
})
it('separates stores and methods, uses promos only by choice and never prices a missing item at zero', () => {
  const rates = { [key]: product }
  expect(basket(week, selected, rates, 1000).subtotal).toBe(1498)
  expect(basket(week, { ...selected, promo: true }, rates, 1000).subtotal).toBe(1258)
  expect(basket(week, { ...selected, method: 'delivery' }, rates, 1000).known).toBe(0)
  expect(basket(week, { ...selected, store: '00000001' }, rates, 1000).known).toBe(0)
  expect(offerFor({ ...selected, store: 'manual' }, 'chicken')).toEqual(pack)
  expect(basket(week, selected, rates, 5000).lines.chicken?.amount).toBeNull()
  for (const invalid of [{ stock: 'TEMPORARILY_OUT_OF_STOCK' }, { regular: null }, { available: false }]) {
    expect(basket(week, selected, { [key]: { ...product, ...invalid } }, 1000).known).toBe(0)
  }
  expect(suggestedSize('chicken', product)).toEqual({ unit: 'lb', size: '2' })
  expect(priceSize('yogurt', { ...product, size: '32 oz (227 g)' })).toBeUndefined()
  expect(priceSize('yogurt', { ...product, size: '32 oz (907 g)' })).toMatchObject({
    unit: 'oz',
    size: '32',
  })
  for (const id of ['pita', 'bread', 'tuna', 'rice', 'oil'])
    expect(suggestedSize(id, product)).toBeUndefined()
  expect(suggestedSize('chicken', { ...product, soldBy: 'weight' })).toBeUndefined()
})
it('reads Kroger labels in the right units and prices multipacks only once', () => {
  const read = (id: string, size: string, soldBy = 'unit') => priceSize(id, { ...product, size, soldBy })
  expect(read('egg', '12 ct / 24 oz')).toEqual({ unit: 'each', size: '12', basis: 'pack' })
  expect(read('egg', '1 dozen')?.size).toBe('12')
  expect(read('pita', '4 ct / 11 oz')?.size).toBe('4')
  expect(read('banana', '1 ea')?.unit).toBe('each')
  expect(read('oil', '16.9 fl. oz.')).toMatchObject({ unit: 'fl oz', size: '16.9' })
  expect(read('salmon', '1 lb', 'weight')).toEqual({ unit: 'lb', size: '1', basis: 'bulk' })
  expect(read('feta', 'net wt 10 oz (283g)')).toEqual({ unit: 'oz', size: '10', basis: 'pack' })
  for (const label of ['5.3 oz., 4 pack', '4 x 5.3 oz', '4 pk / 5.3 oz']) {
    expect(read('yogurt', label)).toEqual({ unit: 'oz', size: '21.2', basis: 'pack' })
  }
  for (const label of ['0 oz', 'oz', '2-3 oz', '1/2 lb', '1 qt', '2.5 ct', '32 fl oz', '12oz / 30oz']) {
    expect(read('yogurt', label)).toBeUndefined()
  }
})
it('identifies estimated sizes and asks about cooked or drained yield', () => {
  expect(priceSize('avocado', { ...product, size: '4 ct' })).toEqual({
    size: '600',
    unit: 'g',
    estimated: true,
    basis: 'pack',
  })
  expect(priceSize('blueberries', { ...product, size: '1 pt' })).toMatchObject({
    size: '12',
    unit: 'oz',
    estimated: true,
  })
  expect(priceSize('bread', { ...product, size: '20 oz' })).toMatchObject({
    size: '18',
    unit: 'slice',
    estimated: true,
  })
  expect(priceSize('banana', { ...product, size: '1 lb', soldBy: 'weight' })).toMatchObject({
    basis: 'bulk',
    unit: 'each',
    estimated: true,
  })
  expect(priceSize('rice', product)).toBeUndefined()
  expect(priceSize('tuna', product)).toBeUndefined()
  expect(sizeChoices('tuna', product)).toEqual([
    { label: 'Use 110 g drained', value: { unit: 'g', size: '110', basis: 'pack', estimated: true } },
  ])
})
it('rejects incompatible units, negative values and malformed product matches', () => {
  expect(priceText(dollars('.99'))).toBe('0.99')
  for (const value of ['-1', '0', '1.123', 'NaN', '1e3', '']) expect(() => dollars(value)).toThrow()
  for (const invalid of [
    { unit: 'each' },
    { size: '0' },
    { price: -1 },
    { source: 'kroger', product: 'x' },
    { unit: 'tsp' },
  ]) {
    expect(() =>
      recordFor({ ...sample, pricing: updateOffer(pricing, 'chicken', { ...pack, ...invalid } as Offer) }),
    ).toThrow()
  }
})
it('backs up selections, manual prices and custom checks, accepts old files and excludes live responses', async () => {
  const shopping = toggleItem({}, week, 'chicken', true, selected)
  const { text } = await exportBackup({ ...sample, pricing: selected, shopping, revision: 2 })
  expect(text).not.toContain('"regular"')
  const { plan } = await previewBackup(text, today)
  expect(plan.pricing).toEqual(selected)
  expect(plan.shopping).toEqual(shopping)
  const older = JSON.parse((await exportBackup(sample)).text)
  older.household.version = 5
  older.checksum = createHash('sha256')
    .update(JSON.stringify([older.format, 1, older.createdAt, older.household]))
    .digest('hex')
  expect((await previewBackup(JSON.stringify(older), today)).plan.pricing).toBeUndefined()
})
