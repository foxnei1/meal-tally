import { readdir, readFile } from 'node:fs/promises'
import type { PGlite } from '@electric-sql/pglite'

// The integration tests and fuzz runner exercise the same local migrations.
export async function prepareHouseholdDatabase(db: PGlite, beforeMigration?: string) {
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
  const migrations = new URL('../../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(migrations)).sort()) {
    if (file === beforeMigration) break
    if (/^\d+_.*\.sql$/.test(file)) await db.exec(await readFile(new URL(file, migrations), 'utf8'))
  }
}
