import { readFile } from 'node:fs/promises'
import type { PGlite } from '@electric-sql/pglite'

// The integration tests and fuzz runner exercise the same local migrations.
export async function prepareHouseholdDatabase(db: PGlite) {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now(),
        deleted_at timestamptz,is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
    $$;
    grant usage on schema auth to authenticated;
  `)
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261213224123_household_sync.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261214004517_household_invitations.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261214053533_weekly_plan_history.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261214060350_weekly_recipe_versions.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261216034651_account_onboarding.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261227180103_account_lifecycle_guards.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/20261227184025_account_recovery.sql', import.meta.url),
      'utf8',
    ),
  )
}
