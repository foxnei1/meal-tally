import { savePlan, sample } from '../data/localStorageRepository'
import { copyForm, emptyLibrary, saveRecipe } from '../domain/catalog/library'
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { loadPlan } from '../data/localStorageRepository'

beforeEach(() => {
  localStorage.clear()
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

it('puts individual amounts before cooking steps on the shared dinner printout', async () => {
  const user = userEvent.setup()
  await user.click(button(/^Recipe$/))
  expect(screen.getByRole('dialog').textContent).toContain('Measure before mixing')
  const paper = document.querySelector('.recipe-paper')!
  const chicken = Array.from(paper.querySelectorAll('tbody tr')).find((row) =>
    row.textContent.includes('Chicken breast'),
  )!
  expect(Array.from(chicken.querySelectorAll('td'), (c) => c.textContent).slice(-3))
    .toEqual(['14 oz', '6 oz', '8 oz'])
  expect(paper.textContent).toContain('165°F (74°C)')
  expect(paper.textContent).not.toContain('For young children')
  expect(paper.querySelector('a[href*="foodsafety.gov"]')).toBeTruthy()
})

it('shows the egg temperature and sources in the library and on paper', async () => {
  const user = userEvent.setup()
  await user.click(button('Recipes'))
  await user.click(button('Open Spanish potato tortilla'))
  for (const view of [screen.getByRole('dialog'), document.querySelector('.recipe-paper')!]) {
    expect(view.textContent).toContain('160°F (71°C)')
    expect(view.textContent).toContain('fraction of a beaten egg')
    expect(view.querySelector('a[href*="fda.gov"][href*="egg-safety"]')).toBeTruthy()
    expect(view.querySelector('a[href*="foodsafety.gov"]')).toBeTruthy()
  }
})

it('shows the shrimp thawing instructions and storage limits in the dialog and on paper', async () => {
  const user = userEvent.setup()
  await user.click(button('Recipes'))
  await user.click(button('Open Garlic shrimp'))
  for (const view of [screen.getByRole('dialog'), document.querySelector('.recipe-paper')!]) {
    expect(view.textContent).toContain('Peeled shrimp · cooked weight')
    expect(view.textContent).toContain('remove vacuum packaging before refrigerator thawing')
    expect(view.textContent).toContain('1 hour above 90°F')
    expect(view.querySelector('a[href*="fda.gov"][href*="page=98"]')).toBeTruthy()
  }
})

it('prints the matching cooked ingredients and thawing warning for salmon', async () => {
  const user = userEvent.setup()
  await user.click(button('Recipes'))
  await user.click(button('Open Salmon + greens'))
  for (const view of [screen.getByRole('dialog'), document.querySelector('.recipe-paper')!]) {
    expect(view.textContent).toContain('remove vacuum packaging before refrigerator thawing')
    expect(view.textContent).toContain('145°F (63°C)')
    expect(view.textContent).toContain('1 cup dry brown rice')
    expect(view.textContent).not.toContain('1 cup dry quinoa')
    expect(view.textContent).toContain('black pepper')
    expect(view.querySelector('a[href*="fda.gov"][href*="page=98"]')).toBeTruthy()
  }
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
  const fast = button(/Full fast.*No meals for Adult A/)
  expect(fast.querySelector('img')).toBeNull()
  expect(fast.textContent).not.toContain('Lentil and feta stuffed peppers')
  await user.click(fast)
  expect(screen.getByText('43.5 hours planned')).toBeTruthy()
})

it('saves a household with separate menus, then restores it and a dated edit', async () => {
  const user = userEvent.setup()
  await user.click(button('Set up household'))
  await user.selectOptions(select('Shared meals'), 'independent')
  await user.click(button('Continue'))
  const display = () => screen.getByRole('textbox', { name: 'Display name' })
  await user.clear(display())
  await user.type(display(), 'River')
  await user.click(button('Continue'))
  await user.clear(display())
  await user.type(display(), 'Sam')
  await user.click(button('Review plan'))
  expect(screen.getAllByText('Fits targets')).toHaveLength(3)
  expect(localStorage.length).toBe(0)
  await user.click(button('Save household'))
  expect(screen.getByText('Solo meal')).toBeTruthy()
  await user.click(button('Week'))
  await user.click(button('Next week'))
  await user.click(button('Edit my schedule'))
  await user.selectOptions(select('Daily eating window'), '10:30')
  await user.click(button('Use schedule'))
  cleanup()
  render(<App today="2026-06-23" />)
  expect(screen.getByRole('option', { name: 'River' })).toBeTruthy()
  expect(button(/Dinner · 4 PM/)).toBeTruthy()
  await user.selectOptions(select('Active adult'), 'B')
  expect(button(/Dinner · 5:30 PM/)).toBeTruthy()
  expect(button(/Orange and pistachio salmon/)).toBeTruthy()
})

it('previews a match when edited targets no longer fit, and waits for household confirmation', async () => {
  const user = userEvent.setup()
  const original = loadPlan()
  await user.click(button('Set up household'))
  await user.click(button('Adult B'))
  const calories = screen.getByLabelText('Target average (kcal/day)')
  await user.clear(calories)
  await user.type(calories, '2065.14')
  await user.click(toggle('Meal limits'))
  await user.click(toggle('Fast day'))
  await user.click(toggle('Feast day'))
  await user.click(toggle('Refeed day'))
  await user.click(button('Review'))
  expect(await screen.findByText(/Updated the menu preview for your targets/)).toBeTruthy()
  expect(screen.getAllByText(/14,456 kcal target/)).toHaveLength(3)
  expect(loadPlan()).toEqual(original)
  await user.click(button('Discard preview'))
  expect(screen.queryByText(/Updated the menu preview/)).toBeNull()
  expect(loadPlan()).toEqual(original)
  await user.click(button('Find matching menus'))
  await user.click(button('Save household'))
  expect(loadPlan().settings.home.profiles.B.average).toBe('2065.14')
  expect(loadPlan().settings.home.profiles.B.limits).toMatchObject({
    enabled: true,
    meal: '1000',
    snack: '500',
  })
}, 15000)

it('allows a conflicting exclusion to be saved as a draft without replacing the current plan', async () => {
  const user = userEvent.setup()
  await user.click(button('Set up household'))
  await user.click(button('Continue'))
  await user.click(button('Milk'))
  await user.click(button('Continue'))
  await user.click(button('Review plan'))
  expect(screen.queryByRole('button', { name: 'Save household' })).toBeNull()
  expect(screen.getAllByText(/conflicts with a food exclusion/).length).toBeGreaterThan(0)
  await user.click(button('Save draft'))
  cleanup()
  render(<App today="2026-06-16" />)
  expect(button(/Lentil \+ feta salad/)).toBeTruthy()
  await user.click(button('Resume setup'))
  await user.click(button('Continue'))
  expect(button('Milk').getAttribute('aria-pressed')).toBe('true')
})

it('retains flexible family portions without putting children in the adult planner', async () => {
  const user = userEvent.setup()
  await user.click(button('Set up household'))
  await user.click(button('Add family adult'))
  await user.click(button('Add child'))
  await user.click(button('Edit Child 1'))
  expect(screen.queryByRole('switch', { name: 'Fast day' })).toBeNull()
  expect(screen.queryByText('Daily energy')).toBeNull()
  await user.selectOptions(select('Age group'), '3-5')
  expect(screen.getByText(/USDA program minimums/)).toBeTruthy()
  await user.selectOptions(select('Extra per shared dish'), '2')
  await user.click(button('Review plan'))
  await user.click(button('Save household'))
  cleanup()
  render(<App today="2026-06-16" />)
  expect(within(select('Active adult')).getAllByRole('option')).toHaveLength(2)
  expect(screen.getByText('23 oz')).toBeTruthy()
  expect(screen.getByText('9 oz')).toBeTruthy()
  expect(screen.getByText('6 oz')).toBeTruthy()
  await user.selectOptions(select('View portion'), 'Compare everyone')
  const comparison = within(screen.getByRole('table', { name: 'Portions by diner' }))
  for (const name of ['Adult A', 'Adult B', 'Adult 1 Estimate', 'Child 1 Estimate'])
    expect(comparison.getByRole('columnheader', { name })).toBeTruthy()
  const chicken = within(comparison.getByRole('row', { name: /chicken/i }))
  expect(chicken.getAllByRole('cell').map((el) => el.textContent)).toEqual(['6 oz', '8 oz', '6 oz', '3 oz'])
  await user.selectOptions(select('View portion'), screen.getByRole('option', { name: 'Child 1' }))
  expect(screen.getByText(/Serving guide · Child 1/)).toBeTruthy()
  await user.click(button('Monday, June 15'))
  expect(screen.getByText(/Family meals/)).toBeTruthy()
  expect(button(/Dinner · 3 people/)).toBeTruthy()
  await user.click(button(/Dinner · 3 people/))
  for (const view of [screen.getByRole('dialog'), document.querySelector('.recipe-paper')!]) {
    expect(view.textContent).toContain('For young children')
    expect(view.textContent).toContain('whole or chopped nuts')
    expect(view.textContent).toContain('whole olives and dried dates')
    expect(view.textContent).toContain('Thin tahini')
    expect(view.querySelector('a[href*="cdc.gov"]')).toBeTruthy()
  }
})

it('lets the household remove either original profile and change lead without orphaning an exception', async () => {
  const user = userEvent.setup()
  await user.click(button('Schedule'))
  await user.selectOptions(select('Daily eating window'), '10:30')
  await user.click(button('Use schedule'))
  await user.click(button('Household'))
  await user.click(button('Add adult plan'))
  await user.click(button('Remove Adult A'))
  await user.click(button('Remove'))
  expect((select('Menu lead') as HTMLSelectElement).value).toBe('B')
  await user.click(button('Adult 1'))
  expect(toggle('Refeed day').getAttribute('aria-checked')).toBe('false')
  await user.click(toggle('Refeed day'))
  await user.click(button('Review'))
  await user.click(button('Save household'))
  cleanup()
  render(<App today="2026-06-16" />)
  expect((select('Active adult') as HTMLSelectElement).value).toBe('B')
  await user.click(button('Schedule'))
  expect(button('Adult 1')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Adult A' })).toBeNull()
})
it('keeps check-ins per adult, freezes the original intake and supports corrections and removal', async () => {
  const user = userEvent.setup()
  await user.click(button('Progress'))
  expect(screen.queryByLabelText('Morning weight (lb)')).toBeNull()
  await user.click(button('Set up household'))
  await user.click(button('Lose'))
  await user.type(screen.getByLabelText('Starting weight (lb)'), '192')
  await user.type(screen.getByLabelText('Target weight (lb)'), '170')
  await user.type(screen.getByLabelText('Weekly loss (lb)'), '1.5')
  await user.click(button('Review'))
  await user.click(button('Save household'))
  await user.click(button('Progress'))
  const weight = () => screen.getByLabelText('Morning weight (lb)') as HTMLInputElement
  await user.type(weight(), '191.5')
  await user.selectOptions(select('Daily intake'), 'as_planned')
  await user.click(button('Save entry'))
  const logged = loadPlan().journals.A['2026-06-16']
  expect(logged.weightLb).toBe('383/2')
  expect(logged.intake.status).toBe('as_planned')
  await user.selectOptions(select('Active adult'), 'B')
  expect(weight().value).toBe('')
  await user.selectOptions(select('Active adult'), 'A')
  expect(weight().value).toBe('191.5')
  await user.clear(weight())
  await user.type(weight(), '191')
  await user.click(button('Update entry'))
  expect(loadPlan().journals.A['2026-06-16']).toEqual({ ...logged, weightLb: 191 })
  await user.click(button('Delete entry'))
  await user.click(button('Remove'))
  expect(loadPlan().journals.A).toEqual({})
}, 15000)
it('keeps weekly grocery checks through navigation and asks before a bag change resets a checked purchase', async () => {
  const user = userEvent.setup()
  const check = (name: string) =>
    screen.getByRole('checkbox', { name: 'Check ' + name }) as HTMLInputElement
  await user.click(button('Groceries'))
  await user.click(button('Next week'))
  await user.click(check('Peeled shrimp'))
  await user.click(check('Avocado'))
  const before = loadPlan()
  expect(Object.keys(before.shopping['2026-06-21'])).toHaveLength(2)
  await user.click(button('This week'))
  expect(check('Peeled shrimp').checked).toBe(false)
  await user.click(button('Next week'))
  await user.click(button('Prep'))
  await user.click(button('Individual bags'))
  expect(loadPlan()).toEqual(before)
  await user.click(button('Use for this week'))
  const dialog = screen.getByRole('dialog', { name: 'Review checked items' })
  expect(dialog.textContent).toContain('Peeled shrimp')
  expect(dialog.textContent).not.toContain('Avocado')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(loadPlan()).toEqual(before)
  await user.click(button('Use for this week'))
  await user.click(button('Save and update list'))
  expect(loadPlan().settings.baggingByWeek).toEqual({ '2026-06-21': 'individual' })
  await user.click(button('Groceries'))
  expect(check('Peeled shrimp').checked).toBe(false)
  expect(check('Avocado').checked).toBe(true)
  await user.click(button('Portions for Avocado'))
  expect(screen.getByText(/Needed ·/)).toBeTruthy()
  await user.selectOptions(select('List for'), 'A')
  expect(screen.queryByRole('checkbox', { name: 'Check Avocado' })).toBeNull()
  expect(screen.getByText(/share of household requirements/)).toBeTruthy()
}, 18000)

it('reviews a dated recipe swap and its checked purchase before saving, then restores the menu', async () => {
  const user = userEvent.setup()
  await user.click(button('Groceries'))
  await user.click(screen.getByRole('checkbox', { name: 'Check Chicken breast' }))
  const before = loadPlan()
  await user.click(button('Recipes'))
  await user.type(screen.getByRole('searchbox', { name: 'Search recipes' }), 'quinoa chicken')
  await user.click(button('Open Greek chicken'))
  await user.click(button('Choose a date'))
  await user.selectOptions(select('Date'), '3')
  expect(loadPlan()).toEqual(before)
  await user.click(button('Confirm swap'))
  const dialog = screen.getByRole('dialog', { name: 'Review checked items' })
  expect(dialog.textContent).toContain('Chicken breast')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(loadPlan()).toEqual(before)
  await user.click(button('Confirm swap'))
  await user.click(button('Save and update list'))
  expect(loadPlan().settings.swaps).toEqual([
    { day: '2026-06-17', source: 'household', slot: 2, recipe: 'greek' },
  ])
  expect(loadPlan().shopping['2026-06-14']).toBeUndefined()
  await user.click(button('Swap meal'))
  await user.click(button('Restore Salmon + greens'))
  await user.click(button('Confirm swap'))
  expect(loadPlan().settings.swaps).toEqual([])
}, 20000)

it('lets a diner try a suggested swap in preview, discard it, and turn off rating-based picks', async () => {
  const user = userEvent.setup()
  const initial = loadPlan()
  await user.click(button('Week'))
  await user.click(button('Regenerate meal plan'))
  const ratings = screen.getByRole('checkbox', { name: 'Use diner ratings' }) as HTMLInputElement
  expect(ratings.checked).toBe(true)
  await user.click(button('Generate week'))
  expect(screen.getByText('Why these meals?')).toBeTruthy()
  await user.click(button('Monday, June 15'))
  const swaps = screen.getAllByRole('button', { name: /^See swaps for/ })
  expect(swaps).toHaveLength(3)
  expect(swaps[0].getAttribute('aria-label')).not.toContain('Adult A')
  await user.click(swaps[2])
  const picks = await screen.findAllByRole('button', { name: /^Use .* in preview/ }, { timeout: 4000 })
  await user.click(picks[0])
  expect(screen.getByText('Dinner · Manual swap')).toBeTruthy()
  expect(loadPlan()).toEqual(initial)
  await user.click(button('Discard preview'))
  expect(loadPlan()).toEqual(initial)
  await user.click(ratings)
  await user.click(button('Generate week'))
  expect(screen.getByText(/Ratings are off for this preview/)).toBeTruthy()
  expect(screen.queryByText(/Diner favorite/)).toBeNull()
}, 15000)

it('keeps a regenerated week in preview until the user saves it', async () => {
  const user = userEvent.setup()
  const initial = loadPlan()
  await user.click(button('Week'))
  await user.click(button('Regenerate meal plan'))
  await user.click(button('Generate week'))
  expect(button('Save meal plan')).toBeTruthy()
  expect(loadPlan()).toEqual(initial)
  await user.click(button('Discard preview'))
  expect(screen.queryByRole('button', { name: 'Save meal plan' })).toBeNull()
  expect(loadPlan()).toEqual(initial)
  await user.click(button('Generate week'))
  await user.click(button('Save meal plan'))
  expect(Object.keys(loadPlan().settings.generated ?? {})).toHaveLength(7)
  expect(loadPlan().journals).toEqual(initial.journals)
  expect(button('Regenerate meal plan')).toBeTruthy()
}, 12000)

it('saves a three-week starting point and opens the original logged dish after a meal change', async () => {
  const u = userEvent.setup()
  await u.click(button('Week'))
  await u.click(button('Plan history'))
  await u.click(button('Save current plan to history'))
  expect(loadPlan().history).toHaveLength(3)
  await u.click(button('Monday, June 15'))
  expect(screen.getByText('Full fast · 0 kcal')).toBeDefined()
  await u.click(button('Back'))
  await u.click(button('Household'))
  await u.click(button('Review'))
  await u.click(button('Save household'))
  await u.click(button('Progress'))
  await u.selectOptions(select('Daily intake'), 'as_planned')
  await u.click(button('Save entry'))
  const revision = loadPlan().journals.A['2026-06-16'].intake
  expect(revision.status).toBe('as_planned')
  await u.click(button('Week'))
  await u.click(button('Regenerate meal plan'))
  await u.click(button('Generate week'))
  await u.click(button('Save meal plan'))
  await u.click(button('Progress'))
  await u.click(button(/View original portions/))
  expect(screen.getByText('Lentil + feta salad')).toBeTruthy()
  expect(loadPlan().journals.A['2026-06-16'].intake).toEqual(revision)
}, 15000)

it('resumes an imported draft, requires review and saves individual scores without changing the menu', async () => {
  const user = userEvent.setup()
  await user.click(button('Recipes'))
  await user.click(button('Import recipe'))
  await user.click(button('Use an example'))
  await user.click(button('Read recipe'))
  await user.click(button('Save draft'))
  expect(screen.queryByRole('button', { name: 'Open Blueberry walnut bowl' })).toBeNull()
  await user.click(button('Resume draft'))
  await user.click(button('Review recipe'))
  expect(button('Approve recipe').hasAttribute('disabled')).toBe(true)
  await user.click(screen.getByRole('checkbox', { name: /I checked/ }))
  await user.click(button('Approve recipe'))
  const before = loadPlan()
  await user.click(button('Open Blueberry walnut bowl'))
  await user.click(button('5 stars'))
  await user.selectOptions(select('Rate for'), 'B')
  await user.click(button('2 stars'))
  expect(
    within(screen.getByRole('region', { name: 'Family ratings' })).getByText('3.5 · 2 ratings'),
  ).toBeTruthy()
  await user.click(button('Clear rating'))
  const saved = loadPlan()
  expect(Object.values(saved.settings.library!.ratings)).toEqual([{ A: 5 }])
  expect(saved.settings.library!.drafts).toEqual({})
  expect(saved.settings.menu).toEqual(before.settings.menu)
  expect(saved.shopping).toEqual(before.shopping)
  expect(saved.history).toEqual(before.history)
}, 15000)

it('toggles the weekly refeed, previews breakfast and keeps the three other times', async () => {
  const user = userEvent.setup()
  await user.click(button('Schedule'))
  await user.click(toggle('Refeed day'))
  expect(screen.queryByRole('switch', { name: 'Refeed breakfast' })).toBeNull()
  await user.click(toggle('Refeed day'))
  await user.click(toggle('Refeed breakfast'))
  expect(screen.getByText(/38h planned gap/)).toBeTruthy()
  await user.selectOptions(select('Breakfast time'), '07:30')
  expect(screen.getByText(/37.5h planned gap/)).toBeTruthy()
  await user.click(button('Use schedule'))
  await user.click(button('Today'))
  const meals = within(screen.getByRole('region', { name: 'Meals' })).getAllByRole('button', {
    name: /kcal/,
  })
  expect(meals).toHaveLength(4)
  expect(meals[0].textContent).toContain('Breakfast · 7:30 AM')
  expect(meals[1].textContent).toContain('12 PM')
  expect(meals[2].textContent).toContain('3 PM')
  expect(meals[3].textContent).toContain('5:30 PM')
  await user.click(meals[0])
  expect(screen.queryByRole('button', { name: 'Swap meal' })).toBeNull()
  expect(loadPlan().settings.exceptions['2026-06-14'].A?.breakfast?.time).toBe('07:30')
}, 15000)

it('opens a saved custom breakfast while recovering a conflict after Sunday rollover', async () => {
  cleanup()
  const plan = structuredClone(sample)
  plan.configured = true
  const root = 'dish-' + 'a'.repeat(24)
  const s = plan.settings
  s.library = saveRecipe(emptyLibrary, root, { ...copyForm('raspberry'), name: 'Custom berries' }, true)
  s.home.family['family-aa'] = {
    name: 'Sam',
    kind: 'child',
    ageBand: '6-12',
    slots: [2],
    quarters: 2,
    exclude: ['mushroom'],
  }
  s.swaps = [{ day: '2026-12-13', source: 'household', slot: 2, recipe: 'greek' }]
  const b = s.home.profiles.B
  b.routine.breakfast = { recipe: root + '-v1', time: '08:00', quarters: 1 }
  b.routine.feast = null
  b.limits = { enabled: true, meal: '1000', snack: '500' }
  b.average = '2400'
  savePlan(plan)
  render(<App today="2026-12-21" />)
  expect(screen.getByText(/new week needs a compatible menu/)).toBeTruthy()
  await userEvent.setup().click(button('Adult B'))
  expect((select('Breakfast recipe') as HTMLSelectElement).value).toBe(root + '-v1')
  expect(screen.getByText(/311 kcal below the weekly goal/)).toBeTruthy()
})
it('offers to release a pinned dinner that conflicts only with a family serving', async () => {
  cleanup()
  const plan = structuredClone(sample)
  const s = plan.settings
  plan.configured = true
  s.home.family['family-aa'] = {
    name: 'Sam',
    kind: 'child',
    ageBand: '6-12',
    slots: [2],
    quarters: 2,
    exclude: ['fish'],
  }
  s.swaps = [{ day: '2026-12-13', source: 'household', slot: 2, recipe: 'salmon' }]
  savePlan(plan)
  render(<App today="2026-12-14" />)
  const u = userEvent.setup()
  await u.click(button('Review'))
  await u.click(button('Find matching menus'))
  await u.click(
    await screen.findByRole('button', { name: 'Try replacing conflicting swaps' }, { timeout: 5000 }),
  )
  expect(await screen.findByText('Manual swaps replaced in this preview')).toBeTruthy()
  expect(loadPlan().settings.swaps).toEqual(s.swaps)
}, 15000)
