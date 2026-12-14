// @vitest-environment jsdom
import { beforeEach, afterEach, it, vi, expect } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../../app/App'
import { loadPlan, storageKey } from '../../data/localStorageRepository'
import { kroger } from './PriceContext'

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const budget = () => screen.getByRole('region', { name: 'Weekly grocery budget' })
const start = () => render(<App today="2026-06-16" />)
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  start()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('previews package changes, clears only after consent, and keeps weekly overrides after reload', async () => {
  const user = userEvent.setup()
  await user.click(button('Groceries'))
  await user.click(button('Store & budget'))
  await user.type(screen.getByLabelText('Weekly budget ($)'), '85')
  await user.type(screen.getByLabelText('Week of 2026-06-14 ($)'), '10')
  await user.click(button('Save settings'))
  await user.click(screen.getByLabelText('Check Chicken breast'))
  const initial = loadPlan()
  await user.click(button('Price for Chicken breast'))
  const size = screen.getByLabelText('Usable size per pack')
  await user.clear(size)
  await user.type(size, '2')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Unit' }), 'lb')
  await user.type(screen.getByLabelText('Price per pack ($)'), '7.49')
  await user.click(button('Save price'))
  const review = screen.getByRole('dialog', { name: 'Review checked items' })
  expect(review.textContent).toContain('64 oz')
  await user.click(within(review).getByRole('button', { name: 'Cancel' }))
  expect(loadPlan()).toEqual(initial)
  await user.click(button('Save price'))
  await user.click(button('Save and update list'))
  expect(budget().textContent).toContain('At least $4.98 over budget')
  expect(loadPlan().shopping).toEqual({})
  await user.click(button(/Show unpriced/))
  expect(
    button('Price for Chicken breast').closest('.store-item')?.classList.contains('filtered-out'),
  ).toBe(true)
  expect(button('Price for Avocado').closest('.store-item')?.classList.contains('filtered-out')).toBe(false)
  cleanup()
  start()
  await user.click(button('Groceries'))
  expect(budget().textContent).toContain('$14.98')
  await user.click(button('Next week'))
  expect(budget().textContent).toContain('$85.00')
}, 18000)

it('saves selected Kroger IDs and pack settings, rechecks live prices and omits provider data from storage', async () => {
  const user = userEvent.setup()
  const store = '01400376'
  const item = {
    id: '0001111041700',
    title: 'Example breast fillets',
    size: '2 lb',
    soldBy: 'unit',
    regular: 749,
    promo: 629,
    available: true,
    stock: 'HIGH',
    aisle: '4',
    expires: Date.now() + 60000,
  }
  vi.spyOn(kroger, 'status').mockResolvedValue({ configured: true, hosted: true })
  vi.spyOn(kroger, 'locations').mockResolvedValue({
    locations: [{ id: store, name: 'Example market', address: 'Test street' }],
  })
  const search = vi.spyOn(kroger, 'search').mockResolvedValue({ products: [item] })
  const product = vi
    .spyOn(kroger, 'product')
    .mockResolvedValue({ products: [{ ...item, stock: 'TEMPORARILY_OUT_OF_STOCK' }] })
  await user.click(button('Groceries'))
  await user.click(button('Store & budget'))
  await user.click(button('Kroger'))
  await user.type(await screen.findByLabelText('ZIP code'), '45039')
  expect(screen.getByText(/Meal Tally’s Supabase function/)).toBeTruthy()
  await user.click(button('Find stores'))
  await user.click(await screen.findByRole('button', { name: /Example market/ }))
  await user.click(screen.getByRole('checkbox', { name: /promo prices/ }))
  await user.click(button('Save settings'))
  await user.click(button('Price for Chicken breast'))
  await user.click(button('Search'))
  expect(search).toHaveBeenCalledWith(store, 'instore', 'Chicken breast')
  await user.click(await screen.findByRole('button', { name: /Example breast fillets/ }))
  expect(screen.queryByRole('combobox', { name: 'Unit' })).toBeNull()
  expect(screen.getByText('2 lb per pack')).toBeTruthy()
  await user.click(button('Adjust size'))
  expect((screen.getByLabelText('Usable size per pack') as HTMLInputElement).value).toBe('2')
  await user.click(button('Save match'))
  expect(budget().textContent).toContain('$12.58')
  const raw = localStorage.getItem(storageKey)!
  expect(raw).toContain(item.id)
  expect(raw).not.toMatch(/629|749|Example breast|45039|Test street/)
  cleanup()
  start()
  await user.click(button('Groceries'))
  expect(await screen.findByText('Out of stock')).toBeTruthy()
  expect(budget().textContent).not.toContain('$12.58')
  expect(product).toHaveBeenCalledWith(store, 'instore', item.id, expect.anything())
  expect(product).toHaveBeenCalledTimes(1)
  product.mockResolvedValue({ products: [item] })
  await user.click(button('Refresh prices'))
  expect(await screen.findByText('$12.58', { selector: '.line-price b' })).toBeTruthy()
  expect(product).toHaveBeenCalledTimes(2)
  expect(budget().textContent).toContain('$12.58')
  await user.click(button('Price for Chicken breast'))
  await user.click(button('Adjust size'))
  const size = screen.getByLabelText('Usable size per pack')
  await user.clear(size)
  await user.type(size, '3')
  await user.click(button('Save match'))
  await user.click(button('Price for Chicken breast'))
  expect(screen.getByText('3 lb per pack')).toBeTruthy()
  expect(search).toHaveBeenCalledTimes(1)
}, 18000)
