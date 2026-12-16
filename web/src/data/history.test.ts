import { completeDraft, bindProfiles } from '../domain/backups/backup'
import { copyForm, emptyItem, emptyLibrary, saveRecipe } from '../domain/catalog/library'
// @vitest-environment jsdom
import { it, afterEach, expect } from 'vitest'
import { calendar, initialSettings } from '../app/calendar'
import { shift, trend, type Journal } from '../app/progress'
import { sample, recordFor, checked } from './planRecord'
import { mergeHistory, publication, snapshot, historySchema } from './history'
import { cacheCopy, readCopy, checkAccount, offlineKey } from './offline'
import { previewBackup, exportBackup } from '../domain/backups/backup'
import { toggleItem } from '../app/kitchen'
import { regenerate } from '../app/regenerate'
import * as v from 'valibot'

const today = '2026-06-16'
const account = '11111111-1111-4111-8111-111111111111'
const house = '22222222-2222-4222-8222-222222222222'
const old = recordFor({ ...sample, configured: true }, 3)
const dates = calendar(today, old.settings)
const first = dates.weeks[0]
const journal: Journal = {
  [today]: { weightLb: 193, goalLoss: 1, intake: { status: 'as_planned', kcal: 2250, revision: '3' } },
}
afterEach(() => {
  localStorage.clear()
})

it('keeps the exact logged plate across a replan and remaps its people in a restored backup', async () => {
  const logged = { ...old, journals: { A: journal } }
  const history = publication(old, dates, logged, dates)
  expect(history).toHaveLength(1)
  expect(history[0].people.A.days[2].kcal).toBe(2250)
  expect(history[0].people.A.days[1]).toMatchObject({ kcal: 0, meals: [] })
  const saved = recordFor({ ...logged, history }, 4)
  const next = regenerate(
    { settings: saved.settings, dates },
    { scope: 'week', week: 0, allowSeconds: true, keepSwaps: true, seed: 10 },
  )
  const updated = { ...saved, settings: next.settings }
  const entries = publication(saved, dates, updated, next.dates)
  const merged = mergeHistory(history, entries)
  expect(mergeHistory(merged, entries)).toEqual(merged)
  const result = recordFor({ ...updated, history: merged }, 5)
  const a = merged.find((r) => r.revision === 3)!
  const b = merged.find((r) => r.revision === 5)!
  expect(a.people.A.days[2].meals).not.toEqual(b.people.A.days[2].meals)
  const restored = (await previewBackup((await exportBackup(result)).text, today)).plan
  const id = restored.settings.home.lead
  expect(id).not.toBe('A')
  expect(restored.history![0].people[id]).toEqual(a.people.A)
  expect(restored.journals[id]).toEqual(journal)
  expect(restored.history![0].bags.flatMap((b) => Object.keys(b.portions))).toContain(id)
  expect(() => checked({ ...result, history: [a, a] })).toThrow()
  expect(() => checked({ ...result, history: [{ ...a, revision: 6 }] })).toThrow()
})
it('retains checked quantities on a saved version, without creating versions for individual checks', () => {
  const withCheck = { ...old, shopping: toggleItem({}, first, 'chicken', true) }
  expect(publication(old, dates, withCheck, dates)).toEqual([])
  const frozen = snapshot(withCheck, first, 3)
  expect(frozen.list.chicken.checked).toBe(true)
  expect(frozen.bags[0].portions).toEqual(first.prep[0].portions)
  expect(v.is(historySchema, [{ ...frozen, journals: {} }])).toBe(false)
  expect(
    v.is(historySchema, [{ ...frozen, bags: [{ ...frozen.bags[0], portions: { 'adult-ff': 1 } }] }]),
  ).toBe(false)
})
it('caches only a confirmed read-only view on opt-in and rejects stale versions, expiry and account switches', () => {
  const expires = Date.now() + 60000
  const head = {
    house,
    version: 4,
    savedAt: '2026-06-16T21:00:00.372118+00:00',
    plan: recordFor({ ...old, journals: { A: journal } }, 4),
  }
  expect(cacheCopy(head, account, expires, 'A')).toBe(false)
  expect(readCopy()).toBeUndefined()
  expect(cacheCopy(head, account, expires, 'A', true)).toBe(true)
  expect(readCopy()?.weeks.length).toBe(3)
  expect(localStorage.getItem(offlineKey)).not.toMatch(
    /weightLb|journals|goalLoss|pricing|settings|access_token/,
  )
  cacheCopy({ ...head, version: 3 }, account, expires, 'B')
  expect(readCopy()?.member).toBe('A')
  checkAccount(house, expires)
  expect(readCopy()).toBeUndefined()
  cacheCopy(head, account, expires, 'A', true)
  localStorage.setItem(offlineKey, JSON.stringify({ ...readCopy(), expires: Date.now() - 1 }))
  expect(readCopy()).toBeUndefined()
  expect(localStorage.getItem(offlineKey)).toBeNull()
})
it('reconciles three weeks including zero fast days and reports the exact missing inputs', () => {
  const history: Journal = {}
  const weeks = calendar(today, initialSettings).weeks
  const start = weeks[0].week.week_start
  let kcal = 0
  for (const [i, w] of weeks.entries()) {
    const row = snapshot(old, w, 1 + i)
    for (const [d, day] of row.people.A.days.entries()) {
      history[shift(w.week.week_start, d)] = {
        weightLb: d === 0 ? 180 : null,
        goalLoss: d === 0 ? 0 : null,
        intake: { status: 'as_planned', revision: String(row.revision), kcal: day.kcal! },
      }
      kcal += day.kcal!
    }
  }
  const end = shift(start, 21)
  history[end] = { weightLb: 180, goalLoss: 0, intake: { status: 'untracked' } }
  const full = trend(history, end)
  expect(full.window).toMatchObject({ start, end, confirmed_kcal: kcal, estimated_kcal_per_day: 1700 })
  delete history[shift(start, 1)]
  history[shift(start, 7)].weightLb = null
  const incomplete = trend(history, end)
  expect(incomplete.window).toBeNull()
  expect(incomplete.missing_intake).toEqual([shift(start, 1)])
  expect(incomplete.missing_weights).toEqual([shift(start, 7)])
})
it('preserves a concurrent saved week and moves a pending publication to a free revision', async () => {
  const prior = snapshot(old, first, 3)
  const concurrent = { ...prior, revision: 4, name: 'Concurrent' }
  const pending = { ...prior, revision: 4, name: 'Edited' }
  const download = completeDraft(
    { ...old, history: [pending], journals: { A: journal } },
    old,
    { ...old, revision: 4 },
    [prior, concurrent],
  )
  expect(download.history?.map((row) => [row.name, row.revision])).toEqual([
    [prior.name, 3],
    ['Concurrent', 4],
    ['Edited', 5],
  ])
  const preview = await previewBackup((await exportBackup(download)).text, today)
  const imported = Object.keys(preview.plan.settings.home.profiles)
  const matched = bindProfiles(preview, ['A', 'B'], { A: imported[1], B: imported[0] })
  expect(matched.plan.settings.home.lead).toBe('B')
  expect(matched.plan.journals.B).toEqual(journal)
  expect(matched.plan.history![0].people.B.name).toBe('Adult A')
  expect(() => bindProfiles(preview, ['A', 'B'], { A: imported[0], B: imported[0] })).toThrow(
    /different adult/,
  )
  expect(() => bindProfiles(preview, ['A'], {})).toThrow(/different adult/)
})
it('rejects inconsistent bags and purchases even when all fields have valid types', () => {
  const row = snapshot(old, first, 3)
  const index = row.bags.findIndex((b) => b.ingredient === 'salmon')
  expect(index).toBeGreaterThanOrEqual(0)
  for (const change of ['raw', 'fish', 'purchase', 'portion', 'missing']) {
    const broken = structuredClone(row)
    const bag = broken.bags[index]
    if (change === 'raw') bag.raw = 0
    if (change === 'fish') bag.fish = false
    if (change === 'purchase') broken.list.salmon.buy = 0
    if (change === 'portion') bag.portions.A = 1
    if (change === 'missing') broken.bags.splice(index, 1)
    expect(v.is(historySchema, [broken])).toBe(false)
  }
})
it('publishes and restores exact aggregate fractions beyond individual quantity bounds', async () => {
  const s = structuredClone(initialSettings)
  let library = emptyLibrary
  const w = calendar('2026-12-14', s).weeks[0]
  s.swaps = [999983, 999979, 999961, 999959].map((denominator, day) => {
    const root = 'dish-' + String(day + 1).repeat(24)
    const form = copyForm(w.week.menu[day][2])
    form.items.push({ ...emptyItem(), food: 'cinnamon', amount: '1/' + denominator, unit: 'g' })
    library = saveRecipe(library, root, form, true)
    return { day: w.plans.A.dates[day], slot: 2, source: 'household', recipe: root + '-v1' }
  })
  s.library = library
  const week = calendar('2026-12-14', s).weeks[0]
  const next = { ...old, settings: s }
  const row = snapshot(next, week, 3)
  expect(String(row.list.cinnamon.required).length).toBeGreaterThan(48)
  const shopping = toggleItem({}, week, 'cinnamon', true)
  const file = await exportBackup({ ...next, shopping, history: [row] })
  const restored = await previewBackup(file.text, '2026-12-14')
  expect(restored.plan.history?.[0].list.cinnamon).toEqual(row.list.cinnamon)
  expect(restored.plan.shopping).toEqual(shopping)
})
