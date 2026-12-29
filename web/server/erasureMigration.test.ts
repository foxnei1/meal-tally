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
