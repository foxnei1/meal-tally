import type { CartItem } from '../../server/cart-contract'
import type { PlannedWeek } from './calendar'
import { exact, q, zero } from '../domain/nutrition/exact'
import { basket, money, suggestedSize, unitAmount, type Pricing, type Quotes } from './pricing'
import { quantity } from './kitchen'
import { food } from './sample'

export type Modality = CartItem['modality']
export type Edits = Record<string, { skip?: boolean; quantity?: number }>
type Row = {
  upc: string
  names: string[]
  title: string
  size: string
  price: number
  regular: number | null
  promo: number | null
  count: number
  estimated: boolean
  needs: {
    unit: string
    form: string
    amount: ReturnType<typeof q>
    pack: ReturnType<typeof q>
    mismatch: boolean
  }[]
}

function coverage(row: Row, units: number) {
  const first = row.needs[0]
  const shared = row.needs.length > 1
  if (
    row.needs.some(
      (n) => n.mismatch || n.unit !== first.unit || n.form !== first.form || !n.pack.equals(first.pack),
    )
  ) {
    return {
      detail: '',
      warning:
        (shared ? 'Same product for multiple ingredients. ' : '') +
        'Check the saved pack size against the product label.',
    }
  }
  const need = row.needs.reduce((sum, n) => sum.add(n.amount), zero())
  const minimum = need.div(first.pack).ceil().valueOf()
  const buying = first.pack.mul(units)
  const delta = buying.sub(need)
  const format = (n: typeof need) => {
    if (first.unit === 'each') return String(n.valueOf())
    const rounded = n.round(first.unit === 'g' ? 0 : 2)
    if (rounded.equals(0) || rounded.equals(n)) return quantity(exact(n), first.unit)
    return '≈' + quantity(exact(rounded), first.unit)
  }
  const detail = 'Need ' + format(need) + ' · Buying ' + format(buying)
  const warnings = []
  if (shared) warnings.push('Same product for multiple ingredients. Check the match.')
  if (units < minimum) warnings.push('Short by ' + format(delta.abs()) + '.')
  if (units > minimum) {
    const packs = units - minimum
    warnings.push(
      (shared ? 'If shared, ' : '') +
        packs +
        ' extra ' +
        (packs === 1 ? 'pack' : 'packs') +
        ' · ' +
        money(packs * row.price),
    )
  }
  return { detail, warning: warnings.join(' ') }
}
export function cartReview(
  data: PlannedWeek,
  pricing: Pricing,
  quotes: Quotes,
  checked: Record<string, unknown>,
  modality: Modality,
  edits: Edits,
  now = Date.now(),
) {
  const { lines } = basket(data, pricing, quotes, now)
  const excluded: { name: string; reason: string; amount: string }[] = []
  const grouped = new Map<string, Row>()
  let onHand = 0
  for (const [id, line] of Object.entries(lines)) {
    const ingredient = food(id)
    const name = ingredient.name
    if (checked[id]) {
      onHand++
      continue
    }
    const skip = (reason: string) =>
      excluded.push({ name, reason, amount: quantity(data.groceries[id].required, ingredient.unit) })
    if (!line || line.offer.source !== 'kroger') {
      skip(line ? 'Manual price' : 'No Kroger match')
      continue
    }
    const product = line.live
    if (!product) {
      skip('Awaiting a current price')
      continue
    }
    if (product.stock === 'TEMPORARILY_OUT_OF_STOCK') {
      skip('Out of stock')
      continue
    }
    if (product.soldBy === 'weight' || line.offer.basis === 'bulk') {
      skip('Choose the weight at Kroger')
      continue
    }
    if (product.soldBy !== 'unit') {
      skip('Check the selling unit at Kroger')
      continue
    }
    if (!(modality === 'PICKUP' ? product.pickup : product.delivery)) {
      skip(modality === 'PICKUP' ? 'Pickup not confirmed' : 'Delivery not confirmed')
      continue
    }
    if (!line.price) {
      skip('Price unavailable')
      continue
    }
    if (!product.upc || !/^\d{13}$/.test(product.upc)) {
      skip('Check the product code')
      continue
    }
    const { upc } = product
    const group = grouped.get(upc) ?? {
      upc,
      names: [],
      price: line.price,
      regular: product.regular,
      promo: product.promo,
      title: product.title,
      size: product.size,
      count: 0,
      estimated: false,
      needs: [],
    }
    const pack = unitAmount(id, line.offer)
    const label = suggestedSize(id, product)
    // A metric equivalent on a label can be rounded. Don't equate drained or cooked yields to net weight.
    const mismatch =
      !!label &&
      unitAmount(id, { ...line.offer, ...label })
        .div(pack)
        .sub(1)
        .abs()
        .gt('1/100')
    group.needs.push({
      amount: q(data.groceries[id].required),
      unit: ingredient.unit,
      form: 'yield' in ingredient ? 'raw' : ingredient.state,
      pack,
      mismatch,
    })
    group.count += line.count
    group.names.push(name)
    group.estimated ||= !!line.offer.estimated
    grouped.set(upc, group)
  }
  const rows = [...grouped.values()].map((row) => {
    const quantity = edits[row.upc]?.quantity ?? row.count
    return { ...row, ...coverage(row, quantity), quantity, include: !edits[row.upc]?.skip }
  })
  const selected = rows.filter((r) => r.include)
  const items: CartItem[] = selected.map(({ upc, quantity }) => ({ upc, quantity, modality }))
  const subtotal = selected.reduce((sum, r) => sum + r.quantity * r.price, 0)
  const units = selected.reduce((sum, r) => sum + r.quantity, 0)
  const regular = selected.every((r) => r.regular != null)
    ? selected.reduce((sum, r) => sum + r.quantity * r.regular!, 0)
    : null
  const savings = regular == null ? null : regular - subtotal
  const potential = selected.reduce(
    (sum, r) => sum + r.quantity * Math.max(0, r.price - (r.promo ?? r.price)),
    0,
  )
  const valid =
    items.length > 0 &&
    items.every((item) => Number.isSafeInteger(item.quantity) && item.quantity > 0 && item.quantity <= 999)
  const signature = JSON.stringify([items, selected.map((r) => [r.price, r.title, r.size])])
  return {
    rows,
    selected,
    excluded,
    onHand,
    items,
    subtotal,
    units,
    regular,
    savings,
    potential,
    valid,
    signature,
  }
}
export type Review = ReturnType<typeof cartReview>
