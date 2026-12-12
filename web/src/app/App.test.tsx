// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  render(<App today="2026-06-16" />)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const select = (name: string) => screen.getByRole('combobox', { name })
const toggle = (name: string) => screen.getByRole('switch', { name })
const pick = (name: string) =>
  within(screen.getByRole('group', { name: 'Fast day weekday' })).getByRole('button', { name })

it('reconciles the Tuesday meal labels and compares both servings', async () => {
  const user = userEvent.setup()
  const rows = within(screen.getByRole('region', { name: 'Meals' })).getAllByRole('button', {
    name: /kcal/,
  })
  expect(rows.map((r) => r.querySelector('.meal-kcal b')?.textContent)).toEqual(['729', '636', '885'])
  expect(screen.getByText('6 oz')).toBeTruthy()
  expect(screen.getByText('8 oz')).toBeTruthy()
  await user.click(button(/Lentil \+ feta salad/))
  expect(screen.getByRole('region', { name: 'Lentil + feta salad portions' })).toBeTruthy()
  await user.selectOptions(select('Active adult'), 'B')
  expect(screen.getByText('2,500')).toBeTruthy()
})

it('keeps the household dinner available to the eating partner', async () => {
  const user = userEvent.setup()
  await user.click(button('Monday, June 15'))
  expect(screen.queryByRole('img', { name: 'Planned calories by meal' })).toBeNull()
  await user.click(button(/See Adult B/))
  expect(button(/Pepper sirloin/)).toBeTruthy()
  expect(screen.getByText('Solo meal')).toBeTruthy()
})

it('previews timing and preserves each profile and the disabled window', async () => {
  const user = userEvent.setup()
  await user.click(button('Schedule'))
  await user.selectOptions(select('Daily eating window'), '10:30')
  expect(screen.getByText(/13 prep bags/)).toBeTruthy()
  await user.click(toggle('Daily 18:6'))
  expect(screen.getByText(/7 prep bags/)).toBeTruthy()
  await user.click(button('Adult B'))
  expect((select('Daily eating window') as HTMLSelectElement).value).toBe('12:00')
  await user.click(button('Adult A'))
  await user.click(toggle('Daily 18:6'))
  expect((select('Daily eating window') as HTMLSelectElement).value).toBe('10:30')
  await user.click(button('Use schedule'))
  await user.click(button('Today'))
  expect(button(/10:30 AM.*Lentil/)).toBeTruthy()
})

it('rejects collisions, remembers a switched-off weekday, and blocks an infeasible edit', async () => {
  const user = userEvent.setup()
  await user.click(button('Schedule'))
  await user.click(pick('Tuesday'))
  expect(screen.getByRole('alert').textContent).toContain('refeed')
  expect(pick('Monday').getAttribute('aria-pressed')).toBe('true')
  await user.click(pick('Thursday'))
  await user.click(toggle('Fast day'))
  await user.click(button('Use schedule'))
  await user.click(button('Schedule'))
  await user.click(toggle('Fast day'))
  expect(pick('Thursday').getAttribute('aria-pressed')).toBe('true')
  await user.click(toggle('Feast day'))
  expect((button('Use schedule') as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText(/minimum is 2,135 kcal/)).toBeTruthy()
  await user.click(button('Cancel'))
  expect(button(/Lentil \+ feta salad/)).toBeTruthy()
  await user.click(button('Reset sample'))
  expect(screen.getByText('2,250')).toBeTruthy()
})

it('shows the next 14 local dates, mealtimes and the correct fast days for each adult', async () => {
  const user = userEvent.setup()
  await user.click(button('Next 14 days'))
  const days = screen.getAllByRole('article')
  expect(days).toHaveLength(14)
  expect(days.map((row) => row.querySelector('time')?.dateTime)).toEqual(
    Array.from({ length: 14 }, (_, i) => '2026-06-' + (17 + i)),
  )
  expect(screen.getAllByText('No meals planned for Adult A')).toHaveLength(2)
  const monday = within(screen.getByRole('article', { name: 'Monday, June 22' }))
  expect(monday.getByText('Fast day')).toBeTruthy()
  expect(monday.queryByText('Shrimp saganaki')).toBeNull()
  await user.selectOptions(select('Active adult'), 'B')
  expect(monday.getByText('Shrimp saganaki')).toBeTruthy()
  expect(monday.getByText('Dinner · 5:30 PM')).toBeTruthy()
  expect(
    monday.getByText('Shrimp saganaki').closest('button')?.querySelector('img')?.getAttribute('src'),
  ).toBe('/cove/thumb/shrimp_saganaki.webp')
  await user.click(monday.getByRole('button', { name: /Monday, June 22/ }))
  expect(screen.getByText('Solo meal')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Shrimp saganaki' })).toBeTruthy()
  expect(button('Monday, June 22').getAttribute('aria-pressed')).toBe('true')
  await user.click(button('Today'))
  expect(button('Tuesday, June 16').getAttribute('aria-pressed')).toBe('true')
})

it('keeps an edited eating window within the chosen week and member', async () => {
  const user = userEvent.setup()
  await user.click(button('Week'))
  await user.click(button('Next week'))
  expect(screen.getByText('Jun 21 – 27, 2026')).toBeTruthy()
  await user.click(button('Edit my schedule'))
  await user.selectOptions(select('Daily eating window'), '10:30')
  await user.click(button('Use schedule'))
  expect(button('Next week').getAttribute('aria-pressed')).toBe('true')
  await user.click(button('Next 14 days'))
  expect(screen.getAllByText('Dinner · 4 PM')).toHaveLength(6)
  expect(screen.getAllByText('Dinner · 5:30 PM')).toHaveLength(6)
  await user.selectOptions(select('Active adult'), 'B')
  expect(screen.getAllByText('Dinner · 5:30 PM')).toHaveLength(14)
  await user.click(button('In 2 weeks'))
  expect(screen.getByText('Jun 28 – Jul 4, 2026')).toBeTruthy()
  await user.click(button(/Salmon with lemon potato salad/))
  expect(button('Saturday, July 4').getAttribute('aria-pressed')).toBe('true')
  await user.click(button('Reset sample'))
  await user.click(button('Next 14 days'))
  expect(screen.queryByText('Dinner · 4 PM')).toBeNull()
})

it('keeps the last valid window if a time is missing during the spring clock change', async () => {
  cleanup()
  render(<App today="2027-03-14" />)
  const user = userEvent.setup()
  await user.click(button('Schedule'))
  await user.selectOptions(select('Daily eating window'), '02:00')
  expect(screen.getByRole('alert').textContent).toContain('clock change')
  expect((select('Daily eating window') as HTMLSelectElement).value).toBe('12:00')
  await user.selectOptions(select('Daily eating window'), '10:30')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('uses the previous week’s closing time for a Sunday fast', async () => {
  const user = userEvent.setup()
  await user.click(button('Schedule'))
  await user.selectOptions(select('Daily eating window'), '10:30')
  await user.click(button('Use schedule'))
  await user.click(button('Next week'))
  await user.click(button('Edit my schedule'))
  await user.click(pick('Sunday'))
  expect(screen.getByText('43.5h planned gap from Saturday at 4:30 PM to Monday at 12 PM.')).toBeTruthy()
  await user.click(button('Use schedule'))
  await user.click(button(/Lentil and feta stuffed peppers/))
  expect(screen.getByText('43.5 hours planned')).toBeTruthy()
})
