import { expect, it } from 'vitest'
import { calendar } from '../app/calendar'
import { recordFor, sample } from '../data/planRecord'
import { snapshot } from '../data/history'
import { categories, confirmedDays, defaults, quiet, schedule, type Preferences } from './schedule'

const now = Date.parse('2026-06-14T11:00:00Z') // Sunday, 6 AM Chicago
it('keeps a verified Saturday fast end when Sunday becomes the first day in view', () => {
  const settings = structuredClone(home.settings)
  Object.assign(settings.home.profiles.A.routine, { fast: 6, feast: 4, refeed: 2 })
  const saturday = calendar('2027-01-02', settings)
  const sunday = calendar('2027-01-03', settings)
  const history = saturday.weeks.slice(0, 2).map((week) => snapshot({ ...home, settings }, week, 2))
  const end = Date.parse('2027-01-03T18:00:00Z')
  const cues = (view: typeof sunday, saved: typeof history, now: number) =>
    schedule(confirmedDays(view, 'A', saved, zone, settings), prefs, zone, now, 'a')
      .filter((event) => event.event === 'end' && event.at === end)
  const before = cues(saturday, history, end - 30 * 3600000)
  expect(before).toHaveLength(1)
  expect(cues(sunday, history, end - 6 * 3600000)).toEqual(before)
  expect(cues(sunday, history.slice(1), end - 6 * 3600000)).toEqual([])
  expect(cues(sunday, history.slice(0, 1), end - 6 * 3600000)).toEqual([])
})

const zone = 'America/Chicago'
const prefs: Preferences = { ...defaults, enabled: categories }
const day = { date: '2026-06-14', meals: [now + 9 * 3600000] }
const home = recordFor({ ...sample, configured: true }, 2)
const view = calendar(day.date, home.settings)
const saved = snapshot(home, view.weeks[0], 2)

it('uses the confirmed adult schedule, skips fast days and never guesses cooking times', () => {
  const days = confirmedDays(view, 'A', [saved], saved.zone)
  expect(days).toHaveLength(7)
  expect(days[1].meals).toEqual([])
  const alerts = schedule(days, prefs, saved.zone, now, 'phone/a')
  expect(alerts.filter((a) => a.channelId === 'daily_plan')).toHaveLength(6)
  expect(alerts.filter((a) => a.channelId === 'fasting_cues').map((a) => a.event)).toEqual([
    'start',
    'end',
  ])
  expect(alerts.some((a) => a.channelId === 'kitchen_timers')).toBe(false)
  expect(new Set(alerts.map((a) => a.id)).size).toBe(alerts.length)
  expect(confirmedDays(view, 'A', [], saved.zone)).toEqual([])
  expect(confirmedDays(view, 'A', [saved], 'UTC')).toEqual([])
  const different = structuredClone(saved)
  different.people.A.days[0].meals[0].time = '03:05'
  expect(confirmedDays(view, 'A', [different, { ...saved, revision: 1 }], saved.zone)).toEqual([])
})

it('keeps stable installation-specific IDs across refreshes and respects the local seven-day horizon', () => {
  const days = [day, { ...day, date: '2026-06-21' }]
  const run = (key: string) => schedule(days, prefs, zone, now, key)
  const first = run('phone/1/A')
  expect(first.map((a) => a.event)).toEqual(['check-in', 'list', 'preview', 'labels'])
  expect(first.map((a) => new Date(a.at).toISOString().slice(11, 16))).toEqual([
    '12:00',
    '13:00',
    '15:30',
    '18:00',
  ])
  expect(run('phone/1/A')).toEqual(first)
  for (const scope of ['phone/2/A', 'phone/1/B'])
    expect(run(scope).some((a) => first.find((b) => b.id === a.id))).toBe(false)
  expect(schedule(days, defaults, zone, now, 'phone/1/A')).toEqual([])
  expect(schedule(days, prefs, zone, first[2].at, 'phone/1/A')).toEqual(first.slice(-1))
  expect(schedule([day], prefs, 'UTC', now, 'phone/1/A').map((a) => a.event)).toEqual(['labels'])
})

it('skips expired previews, unpublished dates and quiet hours including overnight boundaries', () => {
  expect(quiet('22:00', prefs)).toBe(true)
  expect(quiet('06:59', prefs)).toBe(true)
  expect(quiet('07:00', prefs)).toBe(false)
  expect(quiet('12:30', { ...prefs, quietFrom: '12:30', quietTo: '13:30' })).toBe(true)
  expect(quiet('13:30', { ...prefs, quietFrom: '12:30', quietTo: '13:30' })).toBe(false)
  expect(
    schedule(
      [{ ...day, meals: [now], fast: { startAt: now, endAt: now + 86400000 } }],
      { ...prefs, quietTo: '09:00' },
      zone,
      now,
      'a',
    ).map((a) => a.event),
  ).toEqual(['labels'])
})

it('never shifts a weekly morning into a missing or repeated DST hour', () => {
  for (const [date, morning] of [
    ['2026-03-08', '02:30'],
    ['2026-11-01', '01:30'],
  ]) {
    const alerts = schedule(
      [{ date, meals: [] }],
      { ...prefs, quietFrom: '00:00', quietTo: '00:00', morning },
      zone,
      Date.parse(date + 'T06:00:00Z'),
      'a',
    )
    expect(alerts.map((a) => a.event)).toEqual(['list', 'labels'])
  }
})
