import { copyForm, saveRecipe, emptyLibrary } from '../src/domain/catalog/library'
import { withSwap } from '../src/app/swaps'
import { createHash, randomUUID } from 'node:crypto'
import { prepareHouseholdDatabase } from './householdFixture'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { calendar } from '../src/app/calendar'
import { defaultPricing } from '../src/app/pricing'
import { snapshot } from '../src/data/history'
import { ChangeSignal, household } from './hosted/household'
import type { Bindings } from './hosted/http'
import { checked, recordFor, sample } from '../src/data/planRecord'

const db = new PGlite()
const a = randomUUID(),
  b = randomUUID(),
  outsider = randomUUID(),
  house = randomUUID(),
  other = randomUUID()
const first = recordFor(sample, 1)
const legacyCatalog = '5b24a7372e00cf55b7b92a85724c42e1a334dc12a56d67ce28b4300243f378ec'
const chicken = {
  week: '2026-12-13',
  food: 'chicken',
  purchase: { form: 'raw', unit: 'oz', required: 99, buy: 100 },
}
const rice = { ...chicken, food: 'rice' }
beforeAll(() => prepareHouseholdDatabase(db), 30000)
afterAll(async () => {
  await db.close()
})
async function as(actor: string) {
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor])
}
beforeEach(async () => {
  await db.exec('reset role; truncate auth.users,meal_private.households cascade')
  await db.query(
    "insert into auth.users(id,email) values ($1,'owner@example.test'),($2,'adult@example.test'),($3,'other@example.test')",
    [a, b, outsider],
  )
  await db.query('insert into meal_private.households(id) values ($1),($2)', [house, other])
  await db.query(
    "insert into meal_private.household_users values ($1,$2,'owner'),($1,$3,'adult'),($4,$5,'owner')",
    [house, a, b, other, outsider],
  )
  await as(a)
})
type Result = { status: string; version: number; plan: typeof first; house: string }
async function run(sql: string, args: unknown[]) {
  return (await db.query<{ data: Result }>('select public.' + sql + ' as data', args)).rows[0].data
}
const read = (known: number | null = null) => run('meal_read($1,$2)', [house, known])
const write = (version: number, plan: unknown, item: unknown = null) =>
  run('meal_write($1,$2,$3,$4)', [house, version, plan, item])
it('protects the first publish, reads from another device, and rejects stale replacements', async () => {
  expect(await read()).toMatchObject({ status: 'loaded', version: 0, plan: null })
  expect((await write(0, {})).status).toBe('invalid')
  expect(checked((await write(0, first)).plan).revision).toBe(1)
  await as(b)
  expect(await read(1)).toEqual({ status: 'current' })
  expect((await write(0, first)).status).toBe('denied')
  const next = recordFor({ ...first, configured: true }, 2)
  expect((await run('meal_edit($1,$2,$3,$4)', [house, 1, next, null])).plan.revision).toBe(2)
  await as(a)
  expect((await write(1, first)).status).toBe('conflict')
  expect((await read()).plan.configured).toBe(true)
})
it.each(['journals', 'pricing', 'settings', 'publish'])(
  'lets an adult make the first %s edit on an m1a.1 plan without an owner save',
  async (kind) => {
    const legacy = { ...first, configured: true, catalog: legacyCatalog }
    expect((await write(0, legacy)).status).toBe('loaded')
    await as(b)
    // A single-item merge advances the revision without upgrading the catalog.
    const base = kind === 'pricing' ? await write(1, null, chicken) : await read()
    expect(base.plan.catalog).toBe(legacyCatalog)
    const next = checked(base.plan)
    if (kind === 'journals')
      next.journals.B = {
        '2026-12-13': { weightLb: 150, goalLoss: null, intake: { status: 'untracked' } },
      }
    else if (kind === 'pricing') {
      next.pricing = { ...defaultPricing, budget: 7500 }
      next.shopping = {}
    } else next.settings.home.name = 'Updated household'
    const plan = recordFor(next, next.revision + 1)
    const result =
      kind === 'publish'
        ? await run('meal_publish($1,$2,$3,$4,$5)', [
            house,
            base.version,
            plan,
            JSON.stringify([snapshot(plan, calendar('2026-12-13').weeks[0], plan.revision)]),
            false,
          ])
        : await run('meal_edit($1,$2,$3,$4)', [house, base.version, plan, null])
    expect(result.status).toBe('loaded')
    expect((await read()).plan).toEqual(plan)
  },
)
it('keeps adult permissions, revision checks and catalog direction during an upgrade', async () => {
  await write(0, { ...first, catalog: legacyCatalog })
  await as(b)
  const edit = (plan: unknown, version = 1) => run('meal_edit($1,$2,$3,$4)', [house, version, plan, null])
  const next = recordFor({ ...first, configured: true }, 2)
  expect((await edit({ ...next, pricing: defaultPricing })).status).toBe('denied')
  expect((await edit({ ...next, revision: 3 })).status).toBe('denied')
  expect((await edit({ ...next, catalog: 'a'.repeat(64) })).status).toBe('denied')
  expect((await edit({ ...next, catalog: undefined })).status).toBe('denied')
  expect((await edit(next, 0)).status).toBe('conflict')
  expect((await write(1, next)).status).toBe('denied')
  expect((await edit(next)).status).toBe('loaded')
  expect((await edit({ ...next, revision: 3, catalog: legacyCatalog }, 2)).status).toBe('denied')
  expect((await read()).plan).toEqual(next)
})
it('merges independent checks, retries desired values once and refuses outdated changes', async () => {
  await write(0, first)
  await write(1, null, chicken)
  await as(b)
  const both = await write(1, null, rice)
  expect(both.version).toBe(3)
  expect(Object.keys(checked(both.plan).shopping[chicken.week]).sort()).toEqual(['chicken', 'rice'])
  expect((await write(1, null, rice)).version).toBe(3)
  expect((await write(1, null, { ...chicken, purchase: null })).status).toBe('conflict')
  const latest = await write(3, null, { ...chicken, purchase: null })
  expect(latest.plan.shopping[chicken.week].chicken).toBeUndefined()
  expect((await write(1, null, chicken)).status).toBe('conflict')
  await as(a)
  await write(4, recordFor(latest.plan, 5))
  expect((await write(4, null, chicken)).status).toBe('conflict')
})
it('isolates membership, checks revocation even on poll, and denies unauthenticated or direct writes', async () => {
  await write(0, first)
  await as(outsider)
  expect((await read(1)).house).toBe(other)
  expect((await write(1, null, rice)).status).toBe('denied')
  await expect(db.exec('update meal_private.households set generation=1')).rejects.toThrow()
  await expect(db.exec('delete from meal_private.household_users')).rejects.toThrow()
  await db.exec('reset role')
  await db.query('delete from meal_private.household_users where auth_user_id=$1', [a])
  await as(a)
  expect((await read(1)).status).toBe('denied')
  expect((await write(1, null, rice)).status).toBe('denied')
  await as('')
  expect((await read()).status).toBe('denied')
  await db.exec('set role anon')
  await expect(read()).rejects.toThrow()
  await expect(write(1, null, rice)).rejects.toThrow()
})

const people = (action: string, params = {}) => run('meal_people($1)', [{ action, ...params }])
const email = 'adult@example.test'
const proof = 'one-time-test'
const digest = createHash('sha256').update(proof).digest('hex')
async function invite() {
  await write(0, first)
  expect((await people('link', { profile: 'A' })).status).toBe('roster')
  expect((await people('remove', { id: b })).status).toBe('roster')
  const id = randomUUID()
  expect((await people('invite', { id, email, profile: 'B', digest })).status).toBe('roster')
  await expect(run('meal_delivery($1,$2)', [email, id])).rejects.toThrow()
  await db.exec('set role service_role')
  expect((await run('meal_delivery($1,$2)', [email, id])).status).toBe('eligible')
  await as(b)
  return id
}
it('accepts only the intended confirmed adult once and removes access from live sessions', async () => {
  const id = await invite()
  expect((await read()).status).toBe('denied')
  expect((await people('status')).status).toBe('pending')
  expect((await people('join', { id, proof: 'wrong' })).status).toBe('denied')
  await as(outsider)
  expect((await people('join', { id, proof })).status).toBe('denied')
  expect((await people('cancel', { id })).status).toBe('conflict')
  await as(b)
  expect((await people('join', { id, proof })).status).toBe('joined')
  expect(await people('status')).toEqual({ status: 'member', profile: 'B', role: 'adult' })
  const linked = await read()
  expect(linked.plan.settings.home.profiles.B.personKey).toBeTruthy()
  expect((await people('join', { id, proof })).status).toBe('denied')
  expect((await people('list')).status).toBe('denied')
  expect((await people('remove', { id: a })).status).toBe('denied')
  expect((await write(1, recordFor(first, 2))).status).toBe('denied')
  expect(
    (await run('meal_edit($1,$2,$3,$4)', [house, linked.version, { ...linked.plan, revision: 15 }, null]))
      .status,
  ).toBe('denied')
  await expect(
    db.query('select meal_private.commit_checked($1,$2,$3,$4)', [house, 1, first, null]),
  ).rejects.toThrow()
  expect((await write(1, null, rice)).status).toBe('conflict')
  expect((await write(linked.version, null, rice)).status).toBe('loaded')
  await as(a)
  expect((await people('remove', { id: a })).status).toBe('conflict')
  expect((await people('remove', { id: b })).status).toBe('roster')
  expect((await read()).plan.shopping[chicken.week].rice).toBeTruthy()
  await as(b)
  expect((await people('join', { id, proof })).status).toBe('denied')
  expect((await read(2)).status).toBe('denied')
  expect((await write(2, null, chicken)).status).toBe('denied')
})
it('reserves only available adult profiles and rejects duplicate, revoked or expired invitations', async () => {
  let id = await invite()
  await as(a)
  for (const profile of ['A', 'B', 'family-bbbb', 'adult-123']) {
    expect(
      (await people('invite', { email: 'another@example.test', id: randomUUID(), digest, profile })).status,
    ).toBe('conflict')
  }
  const partial = structuredClone(first)
  delete partial.settings.home.profiles.B
  expect((await write(1, { ...partial, revision: 2 })).status).toBe('linked')
  await people('cancel', { id })
  await as(b)
  expect((await people('join', { id, proof })).status).toBe('denied')
  await as(a)
  id = randomUUID()
  await people('invite', { id, email, profile: 'B', digest })
  await db.exec('set role service_role')
  await run('meal_delivery($1,$2)', [email, id])
  await db.exec("reset role; update meal_private.household_invites set expires_at=now()-interval '1 hour'")
  await as(b)
  expect((await people('join', { id, proof })).status).toBe('denied')
  await db.exec('set role anon')
  await expect(people('status')).rejects.toThrow()
})
it('publishes immutable weeks atomically and limits reads and replacement to authorized users', async () => {
  await write(0, first)
  const row = {
    revision: 1,
    start: '2026-12-13',
    catalog: first.catalog,
    people: {},
    list: {},
    bags: [],
    at: '2026-12-13T00:00:00Z',
  }
  const publish = (version: number, weeks: unknown[], restore = false) =>
    run('meal_publish($1,$2,$3,$4,$5)', [
      house,
      version,
      recordFor(sample, version + 1),
      JSON.stringify(weeks),
      restore,
    ])
  const history = (ver: number) => run('meal_history($1,$2,$3)', [house, ver, 0])
  expect((await publish(1, [row])).status).toBe('loaded')
  await as(b)
  expect((await publish(1, [])).status).toBe('conflict')
  expect((await publish(2, [], true)).status).toBe('denied')
  expect((await publish(2, [{ ...row, revision: 1, name: 'changed' }])).status).toBe('invalid')
  const two = { ...row, revision: 2 }
  expect((await publish(2, [two])).status).toBe('loaded')
  expect(await history(3)).toEqual({ status: 'history', weeks: [two, row] })
  expect((await publish(3, [{ ...row, revision: 6 }])).status).toBe('invalid')
  expect((await read(3)).status).toBe('current')
  await expect(db.query('select * from meal_private.weekly_plans')).rejects.toThrow()
  await as(outsider)
  expect((await history(3)).status).toBe('denied')
  expect((await publish(3, [])).status).toBe('denied')
  await as(a)
  expect((await publish(3, [], true)).status).toBe('loaded')
  expect(await history(4)).toEqual({ status: 'history', weeks: [] })
})

it('wakes a waiting phone on publication and reads its original saved week through the Worker', async () => {
  await write(0, first)
  const signals = new ChangeSignal()
  const account = {
    id: a,
    email: 'owner@example.test',
    tag: 'session',
    access: 'test-only',
    refresh: 'test',
    until: 0,
    renewAt: 0,
    checkAt: 0,
  }
  const env: Bindings = {
    AUTH_LIMIT: { limit: async () => ({ success: true }) },
    SHOPPERS: {
      idFromName: (s) => s,
      get: (key) => ({
        fetch: (r) => {
          expect(key).toBe('changes:' + house)
          return signals.handle(new URL(r.url))
        },
      }),
    },
  }
  const send: typeof fetch = async (url, options) => {
    const args = JSON.parse(String(options!.body))
    let result
    switch (String(url).split('/').at(-1)) {
      case 'meal_read':
        result = await read(args.known_version)
        break
      case 'meal_publish':
        result = await run('meal_publish($1,$2,$3,$4,$5)', [
          args.target,
          args.expected,
          args.incoming,
          JSON.stringify(args.weeks),
          args.restoring,
        ])
        break
      case 'meal_history':
        result = await run('meal_history($1,$2,$3)', [args.target, args.expected, args.skip_rows])
        break
      default:
        throw new Error('unexpected RPC')
    }
    return Response.json(result)
  }
  const request = (data: object) =>
    household(
      new Request('https://test.example/api/household', { method: 'POST', body: JSON.stringify(data) }),
      env,
      account,
      send,
    )
  const waiting = request({ action: 'watch', house, version: 1 })
  const week = snapshot(first, calendar('2026-12-13').weeks[0], 1)
  const saved = await request({
    action: 'save',
    house,
    version: 1,
    weeks: [week],
    plan: recordFor(sample, 2),
  })
  expect(saved.status).toBe(200)
  expect(await (await waiting).json()).toEqual({ status: 'changed' })
  await as(b)
  const loaded = await request({ action: 'history', house, version: 2, offset: 0 })
  expect(await loaded.json()).toEqual({ status: 'history', weeks: [week] })
  await as(outsider)
  expect((await request({ action: 'history', house, version: 2, offset: 0 })).status).toBe(403)
  expect((await request({ action: 'watch', house, version: 2 })).status).toBe(403)
})

it('publishes only matching household recipe versions and preserves them on another device', async () => {
  await write(0, first)
  const root = 'dish-' + 'c'.repeat(24)
  const key = root + '-v1'
  const today = '2026-12-15'
  const original = calendar(today).weeks[0].week.menu[2][2]
  const recipe = { ...copyForm(original), name: 'Family favorite' }
  const library = saveRecipe(emptyLibrary, root, recipe, true)
  const candidate = { ...sample.settings, library }
  const settings = withSwap(
    candidate,
    calendar(today, candidate).weeks[0],
    { day: 2, index: 0, source: 'household', slot: 2 },
    key,
  )
  const plan = recordFor({ ...sample, configured: true, settings }, 2)
  const row = snapshot(plan, calendar(today, settings).weeks[0], 2)
  const publish = (entry: unknown) =>
    run('meal_publish($1,$2,$3,$4,$5)', [house, 1, plan, JSON.stringify([entry]), false])
  expect((await publish({ ...row, editions: { [key]: { ...recipe, name: 'Replaced' } } })).status).toBe(
    'invalid',
  )
  expect((await publish(row)).status).toBe('loaded')
  await as(b)
  expect(await run('meal_history($1,$2,$3)', [house, 2, 0])).toEqual({ status: 'history', weeks: [row] })
  await as(outsider)
  expect((await run('meal_history($1,$2,$3)', [house, 2, 0])).status).toBe('denied')
})

const account = (action: string, options = {}) => run('meal_account($1)', [{ action, ...options }])
const createOwner = () => account('create', { consent: true, plan: first })

it('provisions one independent household only for a verified account and rolls back a bad seed', async () => {
  const fresh = randomUUID()
  await db.exec('reset role')
  await db.query(
    "insert into auth.users(id,email,email_confirmed_at) values ($1,'fresh@example.test',null)",
    [fresh],
  )
  await as(fresh)
  expect((await createOwner()).status).toBe('denied')
  await db.exec('reset role')
  await db.query('update auth.users set email_confirmed_at=now() where id=$1', [fresh])
  await as(fresh)
  expect((await account('status')).status).toBe('unlinked')
  expect((await account('create', { plan: first })).status).toBe('conflict')
  expect((await account('create', { consent: true, plan: {} })).status).toBe('conflict')
  expect((await read()).status).toBe('denied')
  const created = await createOwner()
  expect(created.status).toBe('created')
  expect(created.house).not.toBe(house)
  expect(await account('status')).toMatchObject({ status: 'member', role: 'owner', house: created.house })
  expect((await createOwner()).status).toBe('conflict')
  expect((await read()).version).toBe(1)
  expect((await write(0, first)).status).toBe('denied')
  expect((await account('leave', { house: created.house })).status).toBe('conflict')
  await db.exec('reset role')
  expect((await db.query('select id from meal_private.households')).rows.length).toBe(3)
  await db.exec('set role anon')
  await expect(createOwner()).rejects.toThrow()
})
it('preserves the invitation until the verified recipient joins or declines', async () => {
  const id = await invite()
  expect(await account('status')).toMatchObject({ status: 'pending', id })
  expect((await createOwner()).status).toBe('conflict')
  expect((await account('decline', { id: randomUUID() })).status).toBe('conflict')
  expect((await account('decline', { id })).status).toBe('declined')
  expect((await people('join', { id, proof })).status).toBe('denied')
  expect((await createOwner()).status).toBe('created')
})
it('lets only the verified recipient review a reservation when mail delivery never bound it', async () => {
  await write(0, first)
  await people('remove', { id: b })
  const id = randomUUID()
  expect((await people('invite', { id, email, profile: 'B', digest })).status).toBe('roster')
  await db.exec('reset role')
  await db.query('update auth.users set email_confirmed_at=null where id=$1', [b])
  await as(b)
  expect((await account('status')).status).toBe('denied')
  await db.exec('reset role')
  expect((await db.query('select intended_user from meal_private.household_invites')).rows).toEqual([
    { intended_user: null },
  ])
  await db.query('update auth.users set email_confirmed_at=now() where id=$1', [b])
  await as(b)
  expect(await account('status')).toMatchObject({ status: 'pending', id })
  expect((await read()).status).toBe('denied')
  expect((await people('join', { id, proof: 'wrong' })).status).toBe('denied')
  expect((await createOwner()).status).toBe('conflict')
  expect((await account('decline', { id })).status).toBe('declined')
  expect((await createOwner()).status).toBe('created')
})

it('rechecks both insertion orders if the invitation and owner preflight checks both passed', async () => {
  await write(0, first)
  await people('remove', { id: b })
  const id = randomUUID()
  expect((await people('invite', { id, email, profile: 'B', digest })).status).toBe('roster')
  // Exercise the final INSERT directly, skipping the earlier RPC check to
  // model the other transaction committing between that check and the write.
  await db.exec('reset role')
  await expect(
    db.query("insert into meal_private.household_users values ($1,$2,'owner')", [other, b]),
  ).rejects.toMatchObject({ code: '23505' })
  await as(b)
  expect((await account('status')).status).toBe('pending')
  expect((await account('decline', { id })).status).toBe('declined')
  expect((await createOwner()).status).toBe('created')
  await db.exec('reset role')
  await expect(
    db.query(
      `insert into meal_private.household_invites(id,household_id,created_by,email,profile_id,token_hash)
       values ($1,$2,$3,$4,'B',$5)`,
      [randomUUID(), house, a, email, digest],
    ),
  ).rejects.toMatchObject({ code: '23505' })
  await as(a)
  expect(await people('list')).toMatchObject({ pending: [] })
})

it('locks a joining adult’s address through commit and rejects a competing reservation', async () => {
  const id = await invite()
  await db.exec('reset role')
  // Model a membership insert while the address is still reserved.
  await expect(
    db.query("insert into meal_private.household_users values ($1,$2,'adult')", [other, b]),
  ).rejects.toMatchObject({ code: '23505' })
  await as(b)
  await db.exec('begin')
  try {
    expect((await people('join', { id, proof })).status).toBe('joined')
    const locks = await db.query(
      `select 1 from pg_locks where pid = pg_backend_pid() and locktype = 'advisory'
        and granted and mode = 'ExclusiveLock' and objsubid = 1
        and (classid::bigint << 32 | objid::bigint) = hashtextextended($1, 1)`,
      [email],
    )
    expect(locks.rows).toHaveLength(1)
  } finally {
    await db.exec('commit')
  }
  // The second owner passed preflight before the join committed. The INSERT
  // must check again after it gets the lock, even though the address index is free.
  await db.exec('reset role')
  await expect(
    db.query(
      `insert into meal_private.household_invites(id,household_id,created_by,email,profile_id,token_hash)
       values ($1,$2,$3,$4,'B',$5)`,
      [randomUUID(), other, outsider, email, digest],
    ),
  ).rejects.toMatchObject({ code: '23505' })
  await as(outsider)
  expect((await run('meal_write($1,$2,$3,$4)', [other, 0, first, null])).status).toBe('loaded')
  expect((await people('invite', { id: randomUUID(), email, profile: 'B', digest })).status).toBe('conflict')
  expect(await people('list')).toMatchObject({ pending: [] })
})

it('allows only an operator to retire an expired deletion before Auth maintenance', async () => {
  await as(b)
  expect((await account('delete_check', { scope: 'adult', house, email })).status).toBe('ready')
  const cancel = () => db.query('select meal_private.cancel_expired_deletion($1) as retired', [b])
  await expect(cancel()).rejects.toMatchObject({ code: '42501' })
  await db.exec('set role service_role')
  await expect(cancel()).rejects.toMatchObject({ code: '42501' })
  await db.exec('reset role')
  expect((await cancel()).rows).toEqual([{ retired: false }])
  await db.exec("update meal_private.delete_confirmations set expires_at=now()-interval '1 day'")
  const remove = () => db.query('delete from auth.users where id=$1', [b])
  await expect(remove()).rejects.toThrow(/expired/)
  expect((await cancel()).rows).toEqual([{ retired: true }])
  await remove()
  await as(a)
  expect((await read()).house).toBe(house)
})

it('does not delete a household created after personal deletion was confirmed', async () => {
  await as(b)
  expect((await account('leave', { house })).status).toBe('left')
  expect(await account('delete_check', { scope: 'personal', house: null, email })).toEqual({
    status: 'ready',
    guarded: true,
    erasureReady: true,
  })
  const created = await createOwner()
  expect(created.status).toBe('created')
  const owner = { scope: 'owner', house: created.house, email }
  expect((await account('delete_check', owner)).status).toBe('conflict')
  await expect(db.query('select * from meal_private.delete_confirmations')).rejects.toThrow()
  await db.exec('reset role')
  const remove = () => db.query('delete from auth.users where id=$1', [b])
  await expect(remove()).rejects.toThrow(/Account changed/)
  await db.exec("update meal_private.delete_confirmations set expires_at=now()-interval '1 minute'")
  await expect(remove()).rejects.toThrow(/expired/)
  await as(b)
  expect((await read()).house).toBe(created.house)
  expect((await account('delete_check', { ...owner, email: 'other@example.test' })).status).toBe('conflict')
  expect((await account('delete_check', owner)).status).toBe('ready')
  await db.exec('reset role')
  await remove()
  expect((await db.query('select * from meal_private.delete_confirmations')).rows).toEqual([])
  expect(
    (await db.query('select id from meal_private.households where id=$1', [created.house])).rows,
  ).toEqual([])
})

it('rejects a stale adult deletion after departure and permits a confirmed member deletion', async () => {
  await as(b)
  expect((await account('delete_check', { scope: 'adult', house, email })).status).toBe('ready')
  expect((await account('leave', { house })).status).toBe('left')
  await db.exec('reset role')
  await expect(db.query('delete from auth.users where id=$1', [b])).rejects.toThrow(/Account changed/)
  await db.query("insert into meal_private.household_users values ($1,$2,'adult')", [house, b])
  await as(b)
  expect((await account('delete_check', { scope: 'adult', house, email })).status).toBe('ready')
  await db.exec('reset role')
  await db.query('delete from auth.users where id=$1', [b])
  await as(a)
  expect((await read()).house).toBe(house)
})

it('blocks shared owner deletion, preserves a departing member’s shared record and removes a sole owner’s archive', async () => {
  await write(0, first)
  expect((await account('delete_check', { scope: 'owner', house })).status).toBe('shared')
  await db.exec('reset role')
  await expect(db.query('delete from auth.users where id=$1', [a])).rejects.toThrow(/Remove other members/)
  await as(b)
  expect((await account('leave', { house: other })).status).toBe('conflict')
  expect((await account('leave', { house })).status).toBe('left')
  expect((await read()).status).toBe('denied')
  await as(a)
  expect((await read()).version).toBe(1)
  expect((await account('delete_check', { scope: 'owner', house })).status).toBe('ready')
  await db.exec('reset role')
  await db.query(
    "insert into meal_private.weekly_plans (household_id,week_start,revision,published_at,snapshot) values ($1,'2026-12-13',1,now(),'{}')",
    [house],
  )
  await db.query('delete from auth.users where id=$1', [a])
  expect((await db.query('select id from meal_private.households')).rows).toEqual([{ id: other }])
  expect((await db.query('select 1 from meal_private.weekly_plans')).rows).toEqual([])
  await as(a)
  expect((await account('status')).status).toBe('denied')
  expect((await createOwner()).status).toBe('denied')
})

it('distinguishes ordinary invitation conflicts from a reserved profile', async () => {
  const id = await invite()
  expect((await people('join', { id, proof })).status).toBe('joined')
  expect((await account('leave', { house })).status).toBe('left')
  await as(a)
  const current = await read()
  const plan = recordFor(current.plan, 2)
  plan.settings.home.profiles['adult-c'] = { ...plan.settings.home.profiles.B, name: 'C' }
  delete plan.settings.home.profiles['adult-c'].personKey
  expect((await write(current.version, plan)).status).toBe('loaded')
  const request = (address: string, profile = 'B', invitation = randomUUID()) =>
    people('invite', { id: invitation, email: address, profile, digest })
  const reserved = { status: 'conflict', reason: 'departed' }
  expect(await request('replacement@example.test')).toEqual(reserved)
  expect(await request('replacement@example.test', 'adult-c')).toEqual(reserved)
  expect(await request('owner@example.test')).toEqual({ status: 'conflict' })
  const pending = randomUUID()
  expect(await request(email, 'B', pending)).toMatchObject({ status: 'roster', departed: ['B'] })
  expect(await request(email)).toEqual({ status: 'conflict' })
  expect((await people('cancel', { id: pending })).status).toBe('roster')
  await as(b)
  expect((await createOwner()).status).toBe('created')
  await as(a)
  expect(await request(email)).toEqual({ status: 'conflict' })
  expect(await people('list')).toMatchObject({ pending: [], departed: ['B'] })
})

it.each(['delete', 'leave', 'remove'])(
  'erases a linked adult after %s and protects the remaining household',
  async (path) => {
    const id = await invite()
    expect((await people('join', { id, proof })).status).toBe('joined')
    await as(a)
    const linked = await read()
    const plan = recordFor({ ...linked.plan, configured: true }, 2)
    const day = '2026-12-13'
    const journal = (weightLb: number) => ({
      [day]: { weightLb, goalLoss: null, intake: { status: 'untracked' as const } },
    })
    plan.journals = { A: journal(150), B: journal(187) }
    plan.settings.home.lead = 'B'
    plan.settings.home.profiles.B.name = 'Private diner'
    plan.settings.library = { ...emptyLibrary, ratings: { greek: { A: 4, B: 2 } } }
    plan.settings.exceptions[day] = { B: plan.settings.home.profiles.B.routine }
    plan.draft = { home: plan.settings.home, menu: plan.settings.menu }
    const week = snapshot(plan, calendar(day, plan.settings).weeks[0], 2)
    expect(
      (
        await run('meal_publish($1,$2,$3,$4,$5)', [
          house,
          linked.version,
          plan,
          JSON.stringify([week]),
          false,
        ])
      ).status,
    ).toBe('loaded')
    const version = linked.version + 1
    const { bindProfiles, exportBackup, previewBackup } = await import('../src/domain/backups/backup')
    const preview = await previewBackup((await exportBackup({ ...plan, history: [week] })).text, day)
    const [sourceA, sourceB] = Object.keys(preview.plan.settings.home.profiles)
    const swapped = bindProfiles(preview, ['A', 'B'], { A: sourceB, B: sourceA }).plan
    const swappedWrite = recordFor({ ...swapped, history: undefined }, 3)
    expect(
      (
        await run('meal_publish($1,$2,$3,$4,$5)', [
          house,
          version,
          swappedWrite,
          JSON.stringify(swapped.history),
          true,
        ])
      ).status,
    ).toBe('linked')
    if (path === 'remove') expect((await people('remove', { id: b })).status).toBe('roster')
    if (path === 'leave') {
      await as(b)
      expect((await account('leave', { house })).status).toBe('left')
      await as(a)
    }
    if (path !== 'delete') {
      expect(await people('list')).toMatchObject({ status: 'roster', departed: ['B'] })
      expect(
        await people('invite', {
          id: randomUUID(),
          email: 'replacement@example.test',
          profile: 'B',
          digest,
        }),
      ).toEqual({ status: 'conflict', reason: 'departed' })
      expect(
        await run('meal_publish($1,$2,$3,$4,$5)', [house, version, recordFor(plan, 3), '[]', true]),
      ).toEqual({ status: 'linked', reason: 'departed' })
      expect((await read()).plan.journals.B).toEqual(plan.journals.B)
    }
    await as(b)
    expect(
      (
        await account(
          'delete_check',
          path === 'delete' ? { scope: 'adult', house } : { scope: 'personal', house: null },
        )
      ).status,
    ).toBe('ready')
    await db.exec('reset role')
    await db.query('delete from auth.users where id=$1', [b])
    expect((await db.query('select * from meal_private.profile_assignments')).rows).toEqual([])
    await as(a)
    expect(await people('list')).not.toHaveProperty('departed')
    const result = await read()
    expect(result.version).toBe(version + 1)
    const remaining = checked(result.plan)
    expect(remaining.erasure).toBeTruthy()
    expect(remaining.settings.home.lead).toBe('A')
    expect(remaining.settings.home.profiles).toEqual({ A: plan.settings.home.profiles.A })
    expect(remaining.journals).toEqual({ A: journal(150) })
    expect(remaining.settings.library?.ratings.greek).toEqual({ A: 4 })
    expect(remaining.settings.exceptions).toEqual({})
    expect(remaining.draft?.home.profiles).toEqual(remaining.settings.home.profiles)
    const archive = (await run('meal_history($1,$2,$3)', [house, result.version, 0])) as unknown as {
      weeks: (typeof week)[]
    }
    expect(archive.weeks[0].people).toEqual({ A: week.people.A })
    expect(JSON.stringify(archive.weeks)).not.toContain('Private diner')
    expect(archive.weeks[0].bags.every((bag) => !Object.hasOwn(bag.portions, 'B'))).toBe(true)
    expect((await write(version, null, chicken)).status).toBe('conflict')
    expect((await write(result.version, recordFor(plan, 4))).status).toBe('conflict')
    expect(
      (
        await run('meal_publish($1,$2,$3,$4,$5)', [
          house,
          result.version,
          recordFor(plan, 4),
          JSON.stringify([week]),
          true,
        ])
      ).status,
    ).toBe('conflict')
    expect((await write(result.version, recordFor(remaining, 4))).status).toBe('loaded')
  },
)

it('cleans only invitations for a verified address, including failed delivery', async () => {
  await write(0, first)
  await people('remove', { id: b })
  const id = randomUUID()
  await people('invite', { id, email, profile: 'B', digest })
  await people('cancel', { id })
  await db.exec('reset role')
  const count = async () =>
    (await db.query('select * from meal_private.household_invites where intended_user is null')).rows.length
  expect(await count()).toBe(1)
  await db.query('delete from auth.users where id=$1', [outsider])
  expect(await count()).toBe(1)
  await db.query('delete from auth.users where id=$1', [b])
  expect(await count()).toBe(0)
})
