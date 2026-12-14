// @vitest-environment jsdom
import { afterEach, beforeEach, it, vi, expect } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../../app/App'
import { savePlan, loadPlan } from '../../data/localStorageRepository'
import { sample, recordFor } from '../../data/planRecord'
import { setSessionTag } from '../auth/session'

const house = '11111111-1111-4111-8111-111111111111'
const account = '22222222-2222-4222-8222-222222222222'
const send = vi.fn<typeof fetch>()
const user = () => userEvent.setup()
const button = (name: string) => screen.getByRole('button', { name })
const load = (version = 1, plan = recordFor(sample, version)) =>
  Response.json({
    status: 'loaded',
    house,
    version,
    plan,
    savedAt: '2026-06-16T21:00:00Z',
  })
const mount = () => render(<App today="2026-06-16" account={account} />)
function cloud() {
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  send.mockResolvedValueOnce(load())
  mount()
  return screen.findByRole('button', { name: 'Sync settings' })
}
beforeEach(() => {
  localStorage.clear()
  setSessionTag('a'.repeat(43))
  send.mockReset()
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  setSessionTag()
})
it('only uploads the reviewed browser plan after confirmation, preserving the original', async () => {
  const p = structuredClone(sample)
  p.settings.home.name = 'Island House'
  p.configured = true
  const saved = savePlan(p, account)
  mount()
  expect(send).not.toHaveBeenCalled()
  const u = user()
  send.mockResolvedValueOnce(load())
  await u.click(button('Sync devices'))
  await u.click(button('Review browser plan'))
  expect((button('Replace cloud plan') as HTMLButtonElement).disabled).toBe(true)
  expect(send).toHaveBeenCalledTimes(1)
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({ action: 'read', known: null })
  await u.click(screen.getByLabelText(/Replace the cloud plan/))
  send.mockResolvedValueOnce(load(2, recordFor(saved, 2)))
  await u.click(button('Replace cloud plan'))
  expect(button('Sync settings')).toBeTruthy()
  expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toMatchObject({
    house,
    version: 1,
    action: 'save',
    plan: { settings: { home: { name: 'Island House' } } },
  })
  expect(new Headers(send.mock.calls[1][1]?.headers).get('X-Meal-Session')).toBe('a'.repeat(43))
  expect(loadPlan(account)).toEqual(saved)
})
it('retains an unsuccessful schedule change and does not overwrite a newer version', async () => {
  await cloud()
  const u = user()
  await u.click(button('Schedule'))
  await u.selectOptions(screen.getByLabelText('Daily eating window'), '10:30')
  send.mockResolvedValueOnce(Response.json({}, { status: 409 }))
  await u.click(button('Use schedule'))
  expect(screen.getByRole('alert').textContent).toMatch(/Another device/)
  expect(button('Download my draft')).toBeTruthy()
  expect(
    JSON.parse(String(send.mock.calls[1][1]?.body)).plan.settings.exceptions['2026-06-14'],
  ).toBeTruthy()
  await u.click(button('Keep editing'))
  expect((screen.getByLabelText('Daily eating window') as HTMLSelectElement).value).toBe('10:30')
  expect(loadPlan(account).revision).toBe(0)
})
it('adopts a saved meal swap on focus, then clears the plan on revocation', async () => {
  await cloud()
  const updated = structuredClone(sample)
  updated.settings.swaps = [{ day: '2026-06-16', slot: 2, source: 'household', recipe: 'greek' }]
  const next = recordFor(updated, 2)
  send.mockResolvedValueOnce(load(2, next))
  fireEvent.focus(window)
  await waitFor(() =>
    expect(document.querySelectorAll('.meal-name strong')[2].textContent).toMatch(/Greek chicken/i),
  )
  send.mockResolvedValueOnce(Response.json({}, { status: 403 }))
  fireEvent.focus(window)
  expect(await screen.findByText('Cloud plan unavailable')).toBeTruthy()
  expect(screen.queryByText('Today’s meals')).toBeNull()
  expect(loadPlan(account).revision).toBe(0)
})
it('keeps cloud mode on network failure and never opens a different browser household automatically', async () => {
  const p = structuredClone(sample)
  p.settings.home.name = 'Unrelated plan'
  p.configured = true
  savePlan(p, account)
  localStorage.setItem('meal-tally.sync.' + account, 'cloud')
  send.mockRejectedValueOnce(new Error())
  mount()
  expect(await screen.findByText('Cloud plan unavailable')).toBeTruthy()
  expect(screen.queryByText(/Unrelated plan/)).toBeNull()
  await user().click(button('Open browser copy'))
  expect(button('Sync devices')).toBeTruthy()
})
