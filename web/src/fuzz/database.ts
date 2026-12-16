import assert from 'node:assert/strict'
import * as fc from 'fast-check'
import type { PGlite } from '@electric-sql/pglite'
import { prepareHouseholdDatabase } from '../../server/householdFixture'
import { bindProfiles, completeDraft, exportBackup, previewBackup } from '../domain/backups/backup'
import { recordFor, sample, type LocalPlan } from '../data/planRecord'
import { publication, snapshot, type Snapshot } from '../data/history'
import { example } from './planner'

const owner = '00000000-0000-4000-8000-000000000001'
const house = '00000000-0000-4000-8000-000000000002'
const today = '2026-12-15'
const at = today + 'T12:00:00.000Z'
const inputs = fc.record({
  profile: fc.constantFrom('A', 'B'),
  day: fc.integer({ min: 0, max: 2 }),
  weeks: fc.integer({ min: 1, max: 3 }),
  weight: fc.integer({ min: 100, max: 250 }),
})
type Scenario = 'backups' | 'linked' | 'draft'
type Reply = { status: string; weeks?: Snapshot[]; profile?: string }
async function exercise(
  db: PGlite,
  scenario: Scenario,
  { profile, day, weeks, weight }: { profile: string; day: number; weeks: number; weight: number },
) {
  // Reset between generated inputs, including shrink steps.
  await db.exec('reset role; truncate auth.users,meal_private.households cascade')
  await db.query("insert into auth.users(id,email) values ($1,'owner@example.test')", [owner])
  await db.query('insert into meal_private.households(id) values ($1)', [house])
  await db.query("insert into meal_private.household_users values ($1,$2,'owner')", [house, owner])
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner])
  async function query(sql: string, args: unknown[]) {
    return (await db.query<{ data: Reply }>(sql, args)).rows[0].data
  }
  const people = (action: string) => query('select public.meal_people($1) as data', [{ action, profile }])
  const archive = async (version: number) => {
    const result = await query('select public.meal_history($1,$2,0) as data', [house, version])
    assert.equal(result.status, 'history')
    return result.weeks!
  }
  const publish = (version: number, plan: LocalPlan, restoring = false) =>
    query('select public.meal_publish($1,$2,$3,$4,$5) as data', [
      house,
      version,
      recordFor({ ...plan, history: undefined }, version + 1),
      JSON.stringify(plan.history ?? []),
      restoring,
    ])
  const dates = example()
  const history = dates.weeks.slice(0, weeks).map((w) => snapshot(sample, w, 1, at))
  assert.equal((await publish(0, { ...sample, configured: true, history })).status, 'loaded')
  if (scenario === 'linked') assert.equal((await people('link')).status, 'roster')

  const date = '2026-12-' + (13 + day)
  const kcal = history[0].people[profile].days[day].kcal!
  const entry = {
    weightLb: weight,
    goalLoss: null,
    intake: { status: 'as_planned' as const, kcal, revision: '1' },
  }
  const head = { ...sample, configured: true, revision: 2, journals: { [profile]: { [date]: entry } } }
  assert.equal((await publish(1, head)).status, 'loaded')
  const prior = await archive(2)
  assert.equal(prior.length, weeks)
  // A failed weight-only save offers the pending document as a download.
  // Model that path separately from Backups, which fetches the full archive.
  let download: LocalPlan = { ...head, history: prior }
  if (scenario === 'draft') {
    const next = { ...head, journals: { [profile]: { [date]: { ...entry, weightLb: weight + 1 } } } }
    download = completeDraft({ ...next, history: publication(head, dates, next, dates) }, head, head, prior)
  }
  const file = await exportBackup(download, new Date(at))
  const preview = await previewBackup(file.text, today)
  const imported = Object.keys(preview.plan.settings.home.profiles)[profile === 'A' ? 0 : 1]
  const { plan } =
    scenario === 'linked' ? bindProfiles(preview, [profile], { [profile]: imported }) : preview
  const result = await publish(2, plan, true)
  assert.equal(result.status, 'loaded', 'Owner could not restore their own backup')
  const rows = await archive(3)
  assert.equal(rows.length, weeks, 'Restore lost archived weeks')
  const person = Object.keys(plan.journals)[0]
  if (scenario === 'linked')
    assert.equal((await people('status')).profile, person, 'Owner linked to wrong person')
  const log = plan.journals[person][date]
  assert.equal(log.weightLb, scenario === 'draft' ? weight + 1 : weight)
  assert.deepEqual(log.intake, entry.intake)
  const saved = rows.find((w) => w.start === history[0].start && w.revision === 1)
  assert.equal(
    saved?.people[person]?.days[day].kcal,
    kcal,
    'Lost the original portions for confirmed intake',
  )
}

export function databaseTarget(description: string, runs: number, scenario: Scenario) {
  return {
    description,
    runs,
    async run(options: { seed: number; numRuns: number; path?: string }) {
      const { PGlite } = await import('@electric-sql/pglite')
      const db = new PGlite()
      try {
        await prepareHouseholdDatabase(db)
        return await fc.check(
          fc.asyncProperty(inputs, (values) => exercise(db, scenario, values)),
          options,
        )
      } finally {
        await db.close()
      }
    },
  }
}
