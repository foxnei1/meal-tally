import { createHash } from 'node:crypto'
import { it, expect } from 'vitest'
import { calendar } from '../../app/calendar'
import { toggleItem } from '../../app/kitchen'
import { sample, type LocalPlan } from '../../data/planRecord'
import { exportBackup, previewBackup } from './backup'

const today = '2026-06-16',
  sunday = '2026-06-14'
const now = new Date('2026-06-16T20:25:01Z')
function example() {
  const plan: LocalPlan = structuredClone(sample)
  plan.configured = true
  plan.revision = 18
  const s = plan.settings
  s.home.name = 'Bay "View" {A}'
  s.home.sharing = 'independent'
  s.home.offset = 0
  s.home.family = {
    'family-01': { name: 'Eli', kind: 'child', ageBand: '6-12', quarters: 2, exclude: [], slots: [2] },
  }
  s.exceptions = { [sunday]: { B: { ...s.home.profiles.B.routine, window_start: '10:30' } } }
  s.swaps = [
    { day: '2026-06-17', source: 'B', slot: 2, recipe: 'greek' },
    { day: '2026-06-17', source: 'household', slot: 2, recipe: 'shrimp' },
  ]
  s.baggingByWeek = { [sunday]: 'individual' }
  s.home.profiles.B.units = 'metric'
  plan.journals.B = {
    [today]: {
      weightLb: '333/2',
      goalLoss: null,
      intake: { status: 'as_planned', kcal: 2500, revision: '4' },
    },
  }
  plan.draft = structuredClone({ home: s.home, menu: s.menu })
  plan.draft.home.profiles.B.name = 'Robin'
  delete plan.draft.home.family['family-01']
  plan.draft.home.profiles['adult-12'] = { ...s.home.profiles.B, name: 'Sam' }
  plan.shopping = toggleItem({}, calendar(today, s).weeks[0], 'chicken', true)
  return plan
}

it('exports a sensitive, versioned file and restores each diner, draft, journal and matching grocery check', async () => {
  const plan = example()
  const local = { ...plan, access: 'ignore', deviceId: 'ignore' }
  const { filename, text } = await exportBackup(local, now)
  expect(filename).toBe('meal-tally-2026-06-16T20-25-01Z.json')
  expect(text).not.toContain('ignore')
  expect(JSON.parse(text)).toMatchObject({
    sensitive: true,
    version: 1,
    createdAt: now.toISOString(),
    household: { revision: 18 },
  })
  const { plan: restored, dates } = await previewBackup(text, today)
  const [a, b] = Object.keys(restored.settings.home.profiles)
  expect([a, b]).not.toEqual(['A', 'B'])
  expect(restored.settings.home.lead).toBe(a)
  expect(restored.settings.home.profiles[b]).toEqual(plan.settings.home.profiles.B)
  expect(restored.journals[b]).toEqual(plan.journals.B)
  expect(restored.shopping).toEqual(plan.shopping)
  expect(restored.settings.swaps?.map((s) => s.source)).toEqual([b, 'household'])
  expect(restored.settings.exceptions[sunday][b]).toEqual(plan.settings.exceptions[sunday].B)
  expect(restored.draft?.home.profiles[b].name).toBe('Robin')
  expect(Object.keys(restored.draft!.home.profiles)).toHaveLength(3)
  expect(restored.draft?.home.family).toEqual({})
  expect(Object.values(restored.settings.home.family)).toEqual(Object.values(plan.settings.home.family))
  expect(Object.keys(restored.settings.home.family)).not.toContain('family-01')
  expect(dates).toEqual(calendar(today, restored.settings))
  const original = calendar(today, plan.settings)
  for (const [i, w] of dates.weeks.entries()) {
    const prior = original.weeks[i]
    expect(w.plans[a]).toEqual(prior.plans.A)
    expect(w.plans[b]).toEqual(prior.plans.B)
    expect(w.bags).toBe(prior.bags)
    expect(w.prep.map((b) => [b.day, b.recipe, b.raw])).toEqual(
      prior.prep.map((b) => [b.day, b.recipe, b.raw]),
    )
    expect(Object.entries(w.groceries).map(([id, g]) => [id, g.buy, g.required])).toEqual(
      Object.entries(prior.groceries).map(([id, g]) => [id, g.buy, g.required]),
    )
  }
})

it('allows an unsaved sample to move into a later week without persisting a preview', async () => {
  const { text } = await exportBackup(sample, now)
  const { plan, dates } = await previewBackup(text, '2026-06-23')
  expect(plan.revision).toBe(0)
  expect(dates.weeks[0].week.week_start).toBe('2026-06-21')
  expect(plan.configured).toBe(false)
})

it('rejects incomplete files, duplicate JSON fields including escaped names, unsupported versions and changed data', async () => {
  const { text } = await exportBackup(example(), now)
  for (const [file, pattern] of [
    ['{"format":', /incomplete/],
    [text.replace('"version":1', '"version":1,"version":1'), /duplicate/],
    [text.replace('"configured":true', '"configured":false,"confi\\u0067ured":true'), /duplicate/],
    [text.replace('"version":1', '"version":999'), /supported/],
    [text.replace('"version":6', '"version":55'), /unsupported/],
    [text.replace('Eli', 'Ali'), /damaged/],
    [text.replace(/"catalog":"[^"]+"/, '"catalog":"other"'), /catalog/],
    [text.replace('{"format"', '{"invites":[],"format"'), /supported/],
    [text.replace('"sensitive":true', '"sensitive":false'), /supported/],
  ] as const)
    await expect(previewBackup(file, today)).rejects.toThrow(pattern)
})

it('validates the household independently of the checksum, including past purchases and dated references', async () => {
  const { text } = await exportBackup(example(), now)
  for (const change of [
    (p: LocalPlan) => {
      p.settings.home.lead = 'adult-dead'
    },
    (p: LocalPlan) => {
      p.settings.exceptions[sunday]['adult-dead'] = p.settings.home.profiles.A.routine
    },
    (p: LocalPlan) => {
      p.settings.swaps![0].day = '2026-02-30'
    },
    (p: LocalPlan) => {
      p.settings.swaps!.push(p.settings.swaps![0])
    },
    (p: LocalPlan) => {
      p.journals.B['2026-06-17'] = p.journals.B[today]
    },
    (p: LocalPlan) => {
      p.journals.B[today].intake = { status: 'as_planned', kcal: 1300, revision: '19' }
    },
    (p: LocalPlan) => {
      p.settings.home.profiles.B.exclude = ['chicken']
    },
    (p: LocalPlan) => {
      p.shopping['2025-06-15'] = { chicken: { ...p.shopping[sunday].chicken, unit: 'kg' } }
    },
    (p: LocalPlan) => {
      p.shopping[sunday].chicken.buy = 10000
    },
    (p: LocalPlan) => {
      p.shopping[sunday].chicken = { ...p.shopping[sunday].chicken, buy: 4, required: 4 }
    },
    (p: LocalPlan) => {
      p.draft!.home.profiles.B.name = 'Sam'
    },
    (p: LocalPlan) => {
      Object.assign(p, { token: 'unknown' })
    },
  ]) {
    const envelope = JSON.parse(text)
    change(envelope.household)
    envelope.checksum = createHash('sha256')
      .update(JSON.stringify([envelope.format, envelope.version, envelope.createdAt, envelope.household]))
      .digest('hex')
    await expect(previewBackup(JSON.stringify(envelope), today)).rejects.toThrow()
  }
})
