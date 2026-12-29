// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, vi, it, expect } from 'vitest'
import { calendar } from '../../app/calendar'
import { cartReview } from '../../app/cart'
import { defaultPricing, updateOffer, quoteKey, type Product, type Quotes } from '../../app/pricing'
import { cartReturned } from '../../native/links'
import { CartReview } from './CartReview'
import { cartClient } from './cartClient'
import * as reviewMode from '../auth/reviewMode'
import { PriceProvider, usePrices } from './PriceContext'

const week = calendar('2026-06-16').weeks[0]
const pack = { source: 'kroger', basis: 'pack', size: '2', unit: 'lb', product: '0001111041700' } as const
const pricing = updateOffer({ ...defaultPricing, store: '01400376' }, 'chicken', pack)
const live: Product = {
  id: pack.product,
  upc: '0001111041701',
  title: 'Example chicken breast',
  size: '2 lb',
  stock: 'HIGH',
  regular: 749,
  promo: null,
  soldBy: 'unit',
  available: true,
  pickup: true,
  delivery: false,
  aisle: '1',
  expires: Date.now() + 300000,
}
const rates: Quotes = { [quoteKey(pricing, live.id)]: live }
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('uses the live UPC, pack count and selected modality while excluding checked and unpriced groceries', () => {
  const result = cartReview(week, pricing, rates, {}, 'PICKUP', {})
  expect(result.items).toEqual([{ upc: live.upc, quantity: 2, modality: 'PICKUP' }])
  expect(result.subtotal).toBe(1498)
  expect(result.excluded).toHaveLength(Object.keys(week.groceries).length - 1)
  expect(cartReview(week, pricing, rates, { chicken: true }, 'PICKUP', {})).toMatchObject({
    items: [],
    onHand: 1,
  })
  expect(cartReview(week, pricing, rates, {}, 'DELIVERY', {}).items).toEqual([])
  expect(cartReview(week, pricing, rates, {}, 'PICKUP', { [live.upc!]: { skip: true } }).items).toEqual([])
  const manual = updateOffer(pricing, 'chicken', {
    source: 'manual',
    label: 'Pack',
    basis: 'pack',
    unit: 'lb',
    price: 100,
    size: '1',
  })
  expect(cartReview(week, manual, rates, {}, 'PICKUP', {}).items).toEqual([])
  for (const extra of [
    { stock: 'TEMPORARILY_OUT_OF_STOCK' },
    { expires: 0 },
    { soldBy: 'weight' },
    { pickup: undefined },
    { upc: 'invalid' },
    { regular: null },
  ]) {
    expect(
      cartReview(week, pricing, { [quoteKey(pricing, live.id)]: { ...live, ...extra } }, {}, 'PICKUP', {})
        .items,
    ).toEqual([])
  }
  const second = updateOffer(pricing, 'salmon', pack)
  const grouped = cartReview(week, second, rates, {}, 'PICKUP', {})
  expect(grouped.items).toHaveLength(1)
  expect(grouped.items[0].quantity).toBeGreaterThan(2)
})
it('counts each package once and distinguishes enabled, potential and unknown savings', () => {
  const quote = (regular: number | null) => ({
    [quoteKey(pricing, live.id)]: { ...live, regular, promo: 599 },
  })
  const enabled = { ...pricing, promo: true }
  expect(cartReview(week, pricing, quote(749), {}, 'PICKUP', {})).toMatchObject({
    units: 2,
    regular: 1498,
    subtotal: 1498,
    savings: 0,
    potential: 300,
  })
  const edits = { [live.upc!]: { quantity: 3 } }
  const reviewed = cartReview(week, enabled, quote(749), {}, 'PICKUP', edits)
  expect(reviewed).toMatchObject({ units: 3, regular: 2247, subtotal: 1797, savings: 450, potential: 0 })
  expect(reviewed.selected[0].warning).toContain('1 extra pack · $5.99')
  expect(cartReview(week, enabled, quote(null), {}, 'PICKUP', {})).toMatchObject({
    regular: null,
    savings: null,
    subtotal: 1198,
  })
  expect(cartReview(week, enabled, quote(499), {}, 'PICKUP', {})).toMatchObject({
    regular: 998,
    savings: 0,
    subtotal: 998,
    potential: 0,
  })
})
it('flags a shared pack, a shortage and a conflicting label without changing the request', () => {
  const groceries = {
    chicken: { ...week.groceries.chicken, required: 12 },
    salmon: { ...week.groceries.salmon, required: 12 },
  }
  const shared = cartReview(
    { ...week, groceries },
    updateOffer(pricing, 'salmon', pack),
    rates,
    {},
    'PICKUP',
    {},
  )
  expect(shared.items).toHaveLength(1)
  expect(shared.units).toBe(2)
  expect(shared.rows[0].warning).toContain('If shared, 1 extra pack')
  const short = cartReview(week, pricing, rates, {}, 'PICKUP', { [live.upc!]: { quantity: 1 } })
  expect(short.selected[0].warning).toContain('Short by')
  expect(short.selected[0].detail).toContain('Buying 32 oz')
  const mismatch = updateOffer(pricing, 'chicken', { ...pack, size: '1' })
  expect(cartReview(week, mismatch, rates, {}, 'PICKUP', {}).selected[0].warning).toContain(
    'saved pack size',
  )
})
function show(compareOnly = false) {
  const save = vi.fn()
  let update!: (product: Product) => void
  function Fixture() {
    const { remember } = usePrices()
    update = (p) => remember(pricing, [p])
    return <CartReview data={week} checked={{}} close={() => {}} compareOnly={compareOnly} />
  }
  render(
    <PriceProvider pricing={pricing} save={save}>
      <Fixture />
    </PriceProvider>,
  )
  act(() => update(live))
  return { save, change: () => act(() => update({ ...live, regular: 799 })) }
}
const button = (name: string) => screen.getByRole('button', { name })
it('labels every demo transaction and keeps the reviewer out of a real cart', async () => {
  vi.spyOn(reviewMode, 'inDemo').mockReturnValue(true)
  vi.spyOn(cartClient, 'status').mockResolvedValue({ status: 'connected', intent: 'demo' })
  vi.spyOn(cartClient, 'add').mockResolvedValue({ status: 'added' })
  const user = userEvent.setup()
  show()
  await screen.findByText('Demo cart connected')
  await user.click(button('Review 1 product'))
  expect(screen.queryByText(/existing Kroger cart|check out on Kroger/)).toBeNull()
  await user.click(button('Add to demo cart'))
  await screen.findByText('Added to demo cart')
  expect(button('Disconnect demo cart')).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Open Kroger cart' })).toBeNull()
})
it('rechecks Kroger after a return without replaying cart contents', async () => {
  const status = vi.spyOn(cartClient, 'status').mockResolvedValue({ status: 'pending' })
  const add = vi.spyOn(cartClient, 'add')
  show()
  await screen.findByText('Cancel sign-in')
  status.mockResolvedValue({ status: 'connected', intent: 'test-intent' })
  act(() => { window.dispatchEvent(new Event(cartReturned)) })
  expect(await screen.findByText('Kroger connected')).toBeTruthy()
  expect(add).not.toHaveBeenCalled()
})

it('compares entered checkout totals without signing in, adding or saving', async () => {
  const user = userEvent.setup()
  const status = vi.spyOn(cartClient, 'status').mockResolvedValue({ status: 'added' })
  const add = vi.spyOn(cartClient, 'add').mockResolvedValue({ status: 'added' })
  const { save } = show(true)
  const items = screen.getByLabelText('Kroger items')
  const savings = screen.getByLabelText('Kroger savings')
  await user.type(items, '2')
  await user.type(screen.getByLabelText('Kroger subtotal'), '$16.20')
  expect(screen.getByText('Match')).toBeTruthy()
  expect(screen.getByText('$1.22 more')).toBeTruthy()
  await user.type(savings, '-$2.22')
  expect(screen.getByText('$1.00 less')).toBeTruthy()
  await user.click(button('Increase Chicken breast'))
  expect(screen.getByText('1 less')).toBeTruthy()
  expect(screen.getByText('$8.49 less')).toBeTruthy()
  await user.clear(savings)
  await user.type(savings, '17')
  expect(screen.getByText('Above subtotal')).toBeTruthy()
  expect(screen.queryByText('$8.49 less')).toBeNull()
  await user.type(items, '.5')
  expect(screen.getByText('Whole items only')).toBeTruthy()
  await user.clear(savings)
  await user.type(savings, '0')
  expect(screen.getByText('Match')).toBeTruthy()
  await user.click(screen.getByLabelText('Include Chicken breast'))
  expect(screen.queryByText('Match')).toBeNull()
  expect(status).not.toHaveBeenCalled()
  expect(add).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})
it('requires a fresh final confirmation and sends only the reviewed products once', async () => {
  const user = userEvent.setup()
  vi.spyOn(cartClient, 'status').mockResolvedValue({ status: 'connected', intent: 'test-intent' })
  const add = vi.spyOn(cartClient, 'add').mockResolvedValue({ status: 'added' })
  const { save, change } = show()
  await screen.findByText('Kroger connected')
  await user.click(button('Increase Chicken breast'))
  expect(screen.getAllByText('$22.47').length).toBeGreaterThan(0)
  await user.click(button('Review 1 product'))
  expect(add).not.toHaveBeenCalled()
  change()
  expect((button('Add to Kroger cart') as HTMLButtonElement).disabled).toBe(true)
  await user.click(button('Back'))
  await user.click(button('Review 1 product'))
  await user.click(button('Add to Kroger cart'))
  expect(await screen.findByText('Added to Kroger')).toBeTruthy()
  await user.click(button('Compare with Kroger'))
  expect(screen.getByText('1 product · 3 items · Pickup')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Add to Kroger cart' })).toBeNull()
  await user.click(button('Back'))
  expect(screen.getByText('Added to Kroger')).toBeTruthy()
  expect(add).toHaveBeenCalledExactlyOnceWith('test-intent', [
    { upc: live.upc, quantity: 3, modality: 'PICKUP' },
  ])
  expect(save).not.toHaveBeenCalled()
})
it('asks the shopper to check the cart after an uncertain result', async () => {
  const user = userEvent.setup()
  vi.spyOn(cartClient, 'status').mockResolvedValue({ status: 'connected', intent: 'one' })
  const add = vi.spyOn(cartClient, 'add').mockRejectedValue(new Error('Timeout'))
  show()
  await user.click(await screen.findByRole('button', { name: 'Review 1 product' }))
  await user.click(button('Add to Kroger cart'))
  expect(await screen.findByText('Check your Kroger cart')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Add to Kroger cart' })).toBeNull()
  expect(add).toHaveBeenCalledTimes(1)
})
