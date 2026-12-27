// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { calendar } from '../app/calendar'
import { exportBackup, previewBackup } from '../domain/backups/backup'
import { sha256 } from '../domain/catalog/generated'
import { readCloud, readHistory, writeCloud } from './cloudRepository'
import { snapshot } from './history'
import { loadPlan, savePlan, storageKey } from './localStorageRepository'
import { offlineKey, readCopy } from './offline'
import { checked, recordFor, sample } from './planRecord'

const previous = '5b24a7372e00cf55b7b92a85724c42e1a334dc12a56d67ce28b4300243f378ec'
const unknown = 'a'.repeat(64)
const today = '2026-06-16'
const savedAt = '2026-06-16T12:00:00.000Z'
const house = '11111111-1111-4111-8111-111111111111'
const plan = recordFor(
  {
    ...sample,
    configured: true,
    journals: {
      A: {
        [today]: {
          weightLb: null,
          goalLoss: null,
          intake: { status: 'as_planned', kcal: 2250, revision: '3' },
        },
      },
    },
  },
  3,
)
const weeks = calendar(today, plan.settings).weeks.map((week) => snapshot(plan, week, 3, savedAt))
const priorWeeks = weeks.map((week) => ({ ...week, catalog: previous }))
const legacy = { ...plan, catalog: previous, history: priorWeeks }

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('reads m1a.1 without rewriting browser storage until save and preserves frozen plates offline', () => {
  expect(sha256).not.toBe(previous)
  localStorage.setItem(storageKey, JSON.stringify(legacy))
  const loaded = loadPlan()
  expect(loaded.history).toEqual(weeks)
  expect(localStorage.getItem(storageKey)).toBe(JSON.stringify(legacy))
  savePlan(loaded)
  expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual({ ...plan, revision: 4, history: weeks })
  localStorage.setItem(
    offlineKey,
    JSON.stringify({
      account: '22222222-2222-4222-8222-222222222222',
      house,
      expires: Date.now() + 60000,
      version: 3,
      savedAt,
      weeks: priorWeeks,
      member: 'A',
    }),
  )
  expect(readCopy()?.weeks).toEqual(weeks)
  expect(() => checked({ ...legacy, catalog: unknown })).toThrow()
  expect(() => checked({ ...plan, history: [{ ...weeks[0], catalog: unknown }] })).toThrow()
  expect(() => checked({ ...legacy, history: [{ ...priorWeeks[0], bags: [] }] })).toThrow()
})

it('checks the original backup before upgrading its plan and saved weeks', async () => {
  const backup = JSON.parse((await exportBackup(plan, new Date(savedAt))).text)
  backup.household = legacy
  backup.checksum = createHash('sha256')
    .update(JSON.stringify([backup.format, backup.version, savedAt, legacy]))
    .digest('hex')
  const restored = (await previewBackup(JSON.stringify(backup), today)).plan
  const id = restored.settings.home.lead
  expect(restored.history?.map((w) => w.people[id])).toEqual(weeks.map((w) => w.people.A))
  expect(restored.journals[id]).toEqual(plan.journals.A)
  expect(restored.history?.every((w) => w.catalog === sha256)).toBe(true)
  backup.household = { ...legacy, catalog: sha256 }
  await expect(previewBackup(JSON.stringify(backup), today)).rejects.toThrow(/changed or damaged/)
  backup.household.catalog = unknown
  await expect(previewBackup(JSON.stringify(backup), today)).rejects.toThrow(/catalog differs/)
})

it('sends matching catalog identifiers for a restored cloud plan and its historical weeks', async () => {
  const response = { status: 'loaded', house, version: 3, savedAt, plan: { ...plan, catalog: previous } }
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json(response))
    .mockResolvedValueOnce(Response.json({ status: 'history', weeks: priorWeeks }))
    .mockResolvedValueOnce(Response.json({ ...response, version: 4, plan: { ...plan, revision: 4 } }))
  vi.stubGlobal('fetch', fetch)
  const head = await readCloud()
  const history = await readHistory(head)
  await writeCloud(head, { ...head.plan!, history }, false, false, true)
  const body = JSON.parse(String(fetch.mock.calls[2][1]!.body))
  expect(body.plan.catalog).toBe(sha256)
  expect(body.weeks).toEqual(weeks)
})
