// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultPricing, quoteKey, updateOffer, type Product } from '../../app/pricing'
import { PriceProvider, kroger, usePrices } from './PriceContext'
import { useMatchedPrices } from './useMatchedPrices'

const id = '0001111041700'
const match = { source: 'kroger', basis: 'pack', unit: 'lb', size: '2', product: id } as const
const pricing = updateOffer(
  updateOffer({ ...defaultPricing, store: '01400376' }, 'chicken', match),
  'steak',
  match,
)
const offer = (price = 399): Product => ({
  id,
  title: 'Test pack',
  size: '2 lb',
  soldBy: 'unit',
  stock: 'HIGH',
  available: true,
  aisle: '1',
  regular: price,
  promo: null,
  expires: Date.now() + 300_000,
})
function List({ week }: { week: string }) {
  const { pricing, quotes } = usePrices()
  const { busy, message } = useMatchedPrices(week, ['chicken', 'steak'])
  return (
    <div>
      {quotes[quoteKey(pricing, id)]?.regular ?? 'missing'} {busy ? 'pending' : message}
    </div>
  )
}
const view = (week = 'a') => (
  <PriceProvider pricing={pricing} save={() => {}}>
    <List week={week} />
  </PriceProvider>
)
const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
it('fetches each saved product once, checks before expiry and pauses when idle or hidden', async () => {
  const product = vi.spyOn(kroger, 'product').mockImplementation(async () => ({ products: [offer()] }))
  const el = render(view())
  await advance(100)
  el.rerender(view('b'))
  await advance(250)
  expect(product).toHaveBeenCalledTimes(1)
  expect(screen.getByText(/399/)).toBeTruthy()
  product.mockImplementation(async () => ({ products: [offer(525)] }))
  await advance(280_000)
  expect(product).toHaveBeenCalledTimes(2)
  expect(screen.getByText(/525/)).toBeTruthy()
  await advance(310_000)
  expect(product).toHaveBeenCalledTimes(2)
  expect(screen.getByText(/missing/)).toBeTruthy()
  document.dispatchEvent(new Event('pointerdown'))
  await advance(10)
  expect(product).toHaveBeenCalledTimes(3)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  await advance(320_000)
  expect(product).toHaveBeenCalledTimes(3)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await advance(10)
  expect(product).toHaveBeenCalledTimes(4)
  el.unmount()
  await advance(300_000)
  expect(product).toHaveBeenCalledTimes(4)
})
it('keeps valid prices on failure, retries with a delay and handles missing products without loops', async () => {
  const product = vi
    .spyOn(kroger, 'product')
    .mockImplementationOnce(async () => ({ products: [offer()] }))
    .mockRejectedValueOnce(new Error('Busy.'))
    .mockResolvedValue({ products: [] })
  render(view())
  await advance(250)
  await advance(280_000)
  expect(screen.getByText(/399 Busy/)).toBeTruthy()
  await advance(21_000)
  expect(screen.getByText(/missing/)).toBeTruthy()
  expect(product).toHaveBeenCalledTimes(2)
  await advance(39_000)
  expect(product).toHaveBeenCalledTimes(3)
  expect(screen.getByText(/1 unavailable/)).toBeTruthy()
  await advance(15_000)
  expect(product).toHaveBeenCalledTimes(3)
})
it('waits for reconnection and discards a pending result on a store change', async () => {
  const connected = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const product = vi.spyOn(kroger, 'product').mockImplementation(async () => ({ products: [offer()] }))
  const el = render(view())
  await advance(350)
  expect(product).not.toHaveBeenCalled()
  connected.mockReturnValue(true)
  window.dispatchEvent(new Event('online'))
  await advance(10)
  expect(product).toHaveBeenCalledTimes(1)
  const other = { ...pricing, store: '22222222' }
  el.rerender(
    <PriceProvider pricing={other} save={() => {}}>
      <List week="a" />
    </PriceProvider>,
  )
  expect(screen.getByText(/missing/)).toBeTruthy()
  expect(product.mock.calls[0][3].aborted).toBe(true)
  await advance(300_000)
  expect(product).toHaveBeenCalledTimes(1)
})
