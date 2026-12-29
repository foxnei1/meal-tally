import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { recordFor, checked, sample } from '../src/data/planRecord'
import { prepareHouseholdDatabase } from './householdFixture'

it('upgrades an active and a former adult without changing portions, then deletes by identity', async () => {
  const db = new PGlite()
  const migration = '20261229054622_profile_erasure.sql'
  const owner = crypto.randomUUID(),
    actor = crypto.randomUUID()
  try {
    await prepareHouseholdDatabase(db, migration)
    await db.query(
      "insert into auth.users (id,email) values ($1,'owner@example.test'),($2,'adult@example.test')",
      [owner, actor],
    )
    const orig = recordFor({ ...sample, configured: true }, 8)
    orig.journals.B = { '2026-12-13': { weightLb: 187, goalLoss: null, intake: { status: 'untracked' } } }
    const homes = [crypto.randomUUID(), crypto.randomUUID()]
    for (const home of homes) {
      await db.query(
        'insert into meal_private.households(id,document,generation,saved_at) values ($1,$2,10,now())',
        [home, orig],
      )
      await db.query(
        `insert into meal_private.household_invites
        (id,household_id,created_by,email,intended_user,profile_id,token_hash,accepted_at)
        values(gen_random_uuid(),$1,$2,'adult@example.test',$3,'B',repeat('a',64),now())`,
        [home, owner, actor],
      )
    }
    await db.query(
      "insert into meal_private.household_users values ($1,$2,'owner','A'),($1,$3,'adult','B')",
      [homes[0], owner, actor],
    )
    await db.exec(await readFile(new URL('../../supabase/migrations/' + migration, import.meta.url), 'utf8'))
    const read = async () =>
      (
        await db.query<{ generation: number; document: unknown }>(
          'select generation,document from meal_private.households',
        )
      ).rows
    const before = await read()
    expect(before).toHaveLength(2)
    const keys = new Set<string>()
    for (const { generation, document } of before) {
      const plan = checked(document)
      expect(generation).toBe(11)
      const key = plan.settings.home.profiles.B.personKey!
      expect(key).toBeTruthy()
      keys.add(key)
      delete plan.settings.home.profiles.B.personKey
      expect(plan).toEqual(orig)
    }
    expect(keys.size).toBe(2)
    await db.exec('alter table auth.users disable trigger meal_erase_person')
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor])
    const check = await db.query<{ data: { guarded: boolean; erasureReady: boolean } }>(
      'select public.meal_account($1) as data',
      [{ action: 'delete_check', scope: 'adult', house: homes[0] }],
    )
    expect(check.rows[0].data).toMatchObject({ guarded: false, erasureReady: false })
    await db.exec('alter table auth.users enable trigger meal_erase_person')
    await db.query('delete from auth.users where id=$1', [actor])
    const after = await read()
    expect(after).toHaveLength(2)
    for (const { generation, document } of after) {
      const plan = checked(document)
      expect(generation).toBe(12)
      expect(plan.revision).toBe(9)
      expect(plan.settings.home.profiles).toEqual({ A: orig.settings.home.profiles.A })
      expect(plan.journals).toEqual({})
      expect(plan.erasure).toBeTruthy()
    }
  } finally {
    await db.close()
  }
}, 30000)

it.each(['two actors', 'owner overlap', 'unbound acceptance', 'repeat and pending'])(
  'checks legacy identity history even on a database already at migration nine (%s)',
  async (scenario) => {
    const db = new PGlite()
    const house = crypto.randomUUID()
    const owner = crypto.randomUUID()
    const adult = crypto.randomUUID()
    const other = crypto.randomUUID()
    const erasure = '20261229054622_profile_erasure.sql'
    const sql = (file: string) => readFile(new URL('../../supabase/' + file, import.meta.url), 'utf8')
    try {
      await prepareHouseholdDatabase(db, erasure)
      await db.query(
        `insert into auth.users(id,email) values
          ($1,'owner@example.test'),($2,'first@example.test'),($3,'second@example.test')`,
        [owner, adult, other],
      )
      await db.query(
        'insert into meal_private.households(id,document,generation,saved_at) values ($1,$2,10,now())',
        [house, recordFor({ ...sample, configured: true }, 8)],
      )
      await db.query("insert into meal_private.household_users values ($1,$2,'owner',$3)", [
        house, owner, scenario === 'owner overlap' ? 'B' : 'A',
      ])
      const invite = (actor: string | null, email: string, accepted = true) =>
        db.query(
          `insert into meal_private.household_invites
            (id,household_id,created_by,email,intended_user,profile_id,token_hash,accepted_at)
            values(gen_random_uuid(),$1,$2,$3,$4,'B',repeat('a',64),case when $5 then now() end)`,
          [house, owner, email, actor, accepted],
        )
      await invite(adult, 'first@example.test')
      if (scenario === 'two actors') await invite(other, 'second@example.test')
      if (scenario === 'unbound acceptance') await invite(null, 'unbound@example.test')
      if (scenario === 'repeat and pending') {
        await invite(adult, 'first@example.test')
        await invite(null, 'first@example.test', false)
      }
      const preflight = await sql('checks/profile_erasure_preflight.sql')
      const upgrade = await sql('migrations/20261229181248_profile_reservations.sql')
      if (scenario === 'repeat and pending') await db.exec(preflight)
      else await expect(db.exec(preflight)).rejects.toThrow(/missing or ambiguous/)
      await db.exec(await sql('migrations/' + erasure))
      const state = () => db.query<{ marker: string; generation: number }>(
        "select document #>> '{settings,home,profiles,B,personKey}' as marker, generation from meal_private.households",
      )
      const before = (await state()).rows
      expect(before[0].marker).toBeTruthy()
      if (scenario === 'repeat and pending') await db.exec(upgrade)
      else await expect(db.exec(upgrade)).rejects.toThrow(/ambiguous|unbound/)
      expect((await state()).rows).toEqual(before)
    } finally {
      await db.close()
    }
  },
  30000,
)

it('flags an orphaned legacy invite before upgrading and catches an incomplete backfill on retry', async () => {
  const db = new PGlite()
  const owner = crypto.randomUUID()
  const adult = crypto.randomUUID()
  const house = crypto.randomUUID()
  const sql = (file: string) => readFile(new URL('../../supabase/' + file, import.meta.url), 'utf8')
  const erasure = '20261229054622_profile_erasure.sql'
  try {
    await prepareHouseholdDatabase(db, erasure)
    const preflight = await sql('checks/profile_erasure_preflight.sql')
    const followup = await sql('migrations/20261229181248_profile_reservations.sql')
    const legacy = recordFor({ ...sample, configured: true }, 8)
    const originalB = legacy.settings.home.profiles.B
    delete legacy.settings.home.profiles.B
    await db.query(
      "insert into auth.users (id,email) values ($1,'owner@example.test'),($2,'former@example.test')",
      [owner, adult],
    )
    await db.query(
      'insert into meal_private.households(id,document,generation,saved_at) values ($1,$2,10,now())',
      [house, legacy],
    )
    await db.query("insert into meal_private.household_users values ($1,$2,'owner','A')", [house, owner])
    await db.query(
      `insert into meal_private.household_invites
        (id,household_id,created_by,email,intended_user,profile_id,token_hash,accepted_at)
        values(gen_random_uuid(),$1,$2,'former@example.test',$3,'B',repeat('a',64),now())`,
      [house, owner, adult],
    )
    await expect(db.exec(preflight)).rejects.toThrow(/legacy profile.*missing or ambiguous/)
    // Simulate an installation that already ran migration nine without the preflight.
    await db.exec(await sql('migrations/' + erasure))
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner])
    const save = async (generation: number) =>
      (await db.query<{ result: { status: string } }>(
        'select public.meal_write($1,$2,$3,null) as result', [house, generation, { ...legacy, revision: 9 }],
      )).rows[0].result.status
    expect(await save(10)).toBe('linked')
    await expect(db.exec(followup)).rejects.toThrow(/Incomplete profile erasure backfill/)
    // Only the fixture knows the original profile with certainty.
    legacy.settings.home.profiles.B = originalB
    await db.query('update meal_private.households set document=$1 where id=$2', [legacy, house])
    await db.exec(preflight)
    await expect(db.exec(followup)).rejects.toThrow(/missing a personKey/)
    await db.query("select meal_private.mark_profile($1,'B')", [house])
    await db.exec(followup)
    expect(await save(11)).toBe('linked')
    const { rows } = await db.query<{ document: unknown }>('select document from meal_private.households')
    legacy.settings.home.profiles.B = checked(rows[0].document).settings.home.profiles.B
    legacy.journals.A = { '2026-12-13': { weightLb: 179, goalLoss: null, intake: { status: 'untracked' } } }
    expect(await save(11)).toBe('loaded')
  } finally {
    await db.close()
  }
}, 30000)
