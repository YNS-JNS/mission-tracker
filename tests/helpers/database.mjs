// A real PostgreSQL in memory, with the few parts of Supabase that the migration relies on.
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
const DIR = new URL('../../supabase/migrations/', import.meta.url);
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role supabase_auth_admin nologin;
  create schema auth;
  create table auth.identities (user_id uuid not null, provider text not null, identity_data jsonb not null, last_sign_in_at timestamptz);
  create table auth.sessions (id uuid primary key, user_id uuid not null, created_at timestamptz not null default now(), oauth_client_id uuid);
  create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create publication supabase_realtime;`;
export async function database() {
  const db = new PGlite(); await db.exec(SUPABASE);
  for (const f of (await readdir(DIR)).sort()) await db.exec(await readFile(new URL(f, DIR), 'utf8'));
  return db;
}
