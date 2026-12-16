import { calendar } from '../../app/calendar'
import { snapshot } from '../../data/history'
// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from '../../app/App'
import { exportBackup } from '../../domain/backups/backup'
import { sample, savePlan, loadPlan, storageKey } from '../../data/localStorageRepository'

const day = '2026-06-16'
const button = (name: string) => screen.getByRole('button', { name })
const read = () => localStorage.getItem(storageKey)
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('crypto', webcrypto)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function openBackup(recovery = false) {
  const user = userEvent.setup()
  const incoming = structuredClone(sample)
  incoming.settings.home.name = 'Bay House'
  incoming.configured = true
  incoming.revision = 3
  incoming.journals.A = {
    [day]: { weightLb: 157, intake: { status: 'as_planned', revision: '2', kcal: 2250 }, goalLoss: null },
  }
  const { text } = await exportBackup(incoming)
  const file = new File([text], 'plan.json', { type: 'application/json' })
  render(<App today={day} />)
  if (!recovery) await user.click(button('Backups'))
  async function upload(chosen = file) {
    await user.upload(screen.getByLabelText('Backup file'), chosen)
    if (chosen === file) await screen.findByText('Restore preview')
  }
  async function confirm() {
    await user.click(screen.getByRole('checkbox', { name: /Replace the entire household/ }))
    await user.click(button('Replace household'))
  }
  return { user, upload, confirm }
}

it('requires explicit confirmation, permits cancellation and writes the complete imported household once', async () => {
  const local = savePlan({
    ...sample,
    configured: true,
    draft: { home: sample.settings.home, menu: sample.settings.menu },
  })
  const original = read()
  const { user, upload, confirm } = await openBackup()
  const writes = vi.spyOn(Storage.prototype, 'setItem')
  await upload(new File(['{}'], 'wrong.json', { type: 'application/json' }))
  expect((await screen.findByRole('alert')).textContent).toContain('unchanged')
  await upload()
  expect((button('Replace household') as HTMLButtonElement).disabled).toBe(true)
  await user.click(button('Cancel'))
  expect(read()).toEqual(original)
  expect(loadPlan()).toEqual(local)
  await upload()
  expect(writes).not.toHaveBeenCalled()
  await confirm()
  expect(writes).toHaveBeenCalledTimes(1)
  expect(screen.getByText(/Backup restored · Bay House/)).toBeTruthy()
  const saved = loadPlan()
  expect(saved.revision).toBe(4)
  expect(saved.draft).toBeUndefined()
  expect(saved.journals[saved.settings.home.lead][day].weightLb).toBe(157)
  cleanup()
  render(<App today={day} />)
  expect(screen.getByRole('region', { name: 'Meals' })).toBeTruthy()
  expect(loadPlan()).toEqual(saved)
}, 12000)

it('preserves newer changes made in another tab after preview', async () => {
  const { upload, confirm } = await openBackup()
  await upload()
  const other = savePlan({ ...sample, configured: true })
  await confirm()
  expect(screen.getByRole('alert').textContent).toContain('Another tab')
  expect(loadPlan()).toEqual(other)
})

it('keeps the current plan and preview when storage is full', async () => {
  const original = savePlan({ ...sample, configured: true })
  const { upload, confirm } = await openBackup()
  await upload()
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Quota', 'QuotaExceededError')
  })
  await confirm()
  expect(screen.getByRole('alert').textContent).toContain('full')
  expect(screen.getByText('Restore preview')).toBeTruthy()
  expect(loadPlan()).toEqual(original)
})

it('allows recovery from an unreadable record only if the original is still there', async () => {
  localStorage.setItem(storageKey, '{')
  const { upload, confirm } = await openBackup(true)
  await upload()
  expect(read()).toBe('{')
  localStorage.setItem(storageKey, '{changed')
  await confirm()
  expect(read()).toBe('{changed')
  cleanup()
  const recovery = await openBackup(true)
  await recovery.upload()
  await recovery.confirm()
  expect(loadPlan().settings.home.name).toBe('Bay House')
  expect(screen.getByRole('region', { name: 'Meals' })).toBeTruthy()
}, 12000)
it('identifies an older unsaved draft and warns if a full file has fewer archived weeks', async () => {
  const week = calendar(day, sample.settings).weeks[0]
  savePlan({ ...sample, history: [snapshot(sample, week, 1)] })
  const { upload } = await openBackup()
  const old = await exportBackup({ ...sample, revision: 2 })
  await upload(new File([old.text], 'unsaved-meal-tally-2026-12-14.json', { type: 'application/json' }))
  expect((await screen.findByRole('alert')).textContent).toContain('older conflict draft')
  await upload()
  expect(screen.getByText(/reduce saved week versions from 1 to 0/)).toBeTruthy()
  expect(loadPlan().history).toHaveLength(1)
})
