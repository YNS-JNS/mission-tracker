// Who can read, who can write, what the database refuses, and a real restore. Runs on a real PostgreSQL in memory.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { database } from './helpers/database.mjs';
import { fromProject, verify } from '../scripts/backup.mjs';
const ID = { owner: 1, reader: 2, stranger: 3, unconfirmed: 4, typed: 5, removed: 6 }, uuid = n => `00000000-0000-4000-8000-00000000000${n}`;
const sample = JSON.parse(await readFile(new URL('../site/demo/project.json', import.meta.url), 'utf8'));
let db;
/** Runs one request the way Supabase does: a role and the claims of the signed-in person. */
const as = (who, sql, args) => db.transaction(async t => {
  await t.exec(who === 'anon' ? 'set local role anon' : `set local role ${ID[who] ? 'authenticated' : who}`);
  if (ID[who]) await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uuid(ID[who]), role: 'authenticated', email: 'owner@example.com' })]);
  return (await t.query(sql, args)).rows;
});
const refused = (p, re) => assert.rejects(p, e => (assert.match(e.message, re), true));
const DENIED = /permission denied|owner only/;
const identity = (n, provider, email, verified) => db.query('insert into auth.identities values ($1, $2, $3, now())', [uuid(n), provider, { email, email_verified: verified }]);

before(async () => {
  db = await database();
  await db.exec("insert into private.members (email, role) values ('owner@example.com', 'owner'), ('reader@example.com', 'reader'), ('late@example.com', 'reader'), ('removed@example.com', 'reader')");
  await identity(1, 'github', 'Owner@Example.com', true); await identity(2, 'google', 'reader@example.com', true); await identity(3, 'github', 'stranger@example.com', true);
  await identity(4, 'github', 'late@example.com', false); await identity(5, 'email', 'reader@example.com', true); await identity(6, 'github', 'removed@example.com', true);
  await db.query('select private.restore($1)', [fromProject(sample)]);
});

test('the owner and a reader see the whole project', async () => {
  const all = (await db.query('select count(*)::int n from public.documents')).rows[0].n; assert.ok(all > 30);
  for (const who of ['owner', 'reader']) assert.equal((await as(who, 'select * from public.documents')).length, all, who);
});
test('nobody else reads anything', async () => {
  await refused(as('anon', 'select * from public.documents'), DENIED); await refused(as('service_role', 'select * from public.documents'), DENIED);
  for (const who of ['stranger', 'unconfirmed', 'typed']) { assert.deepEqual(await as(who, 'select * from public.documents'), [], who); assert.deepEqual((await as(who, 'select public.access_me() r'))[0].r, { allowed: false, owner: false }, who); }
  for (const t of ['members', 'changes']) for (const who of ['anon', 'reader', 'owner', 'service_role']) await refused(as(who, `select * from private.${t}`), DENIED);
});
test('nobody changes the project from the site, not even the owner', async () => {
  for (const who of ['anon', 'stranger', 'reader', 'owner', 'service_role']) for (const sql of ["insert into public.documents (collection, id, data) values ('missions', 'x', '{}')", "update public.documents set data = '{}'", 'delete from public.documents', 'truncate public.documents', 'select private.export()', "select private.restore('{}')"])
    await refused(as(who, sql), DENIED);
});
test('only the owner manages the access list', async () => {
  for (const who of ['anon', 'stranger', 'reader', 'typed']) for (const sql of ['select public.access_list()', "select public.access_add('stranger@example.com')", "select public.access_remove('reader@example.com')"]) await refused(as(who, sql), DENIED);
  await as('owner', "select public.access_add('  New@Example.com ')"); let list = (await as('owner', 'select public.access_list() r'))[0].r;
  assert.ok(list.some(m => m.email === 'new@example.com' && !m.owner)); assert.equal(list[0].email, 'owner@example.com'); assert.ok(list[0].seenAt);
  for (const bad of ['', 'nobody', 'a b@example.com']) await refused(as('owner', 'select public.access_add($1)', [bad]), /check constraint/);
  await as('owner', "select public.access_remove('owner@example.com')"); list = (await as('owner', 'select public.access_list() r'))[0].r; assert.ok(list.some(m => m.owner), 'the owner cannot be removed by mistake');
  await refused(db.query("insert into private.members values ('second@example.com', 'owner')"), /members_single_owner/);
});
test('a removed access stops working at once, with the same session', async () => {
  assert.ok((await as('removed', 'select * from public.documents')).length); await as('owner', "select public.access_remove('Removed@example.com')");
  assert.deepEqual(await as('removed', 'select * from public.documents'), []);
});
test('an account is created only for an address of the list', async () => {
  const ask = email => as('supabase_auth_admin', 'select private.before_user_created($1) r', [{ user: { email } }]).then(r => r[0].r);
  assert.deepEqual(await ask('Reader@example.com'), {}); assert.equal((await ask('stranger@example.com')).error.http_code, 403); assert.equal((await ask(null)).error.http_code, 403);
  await refused(as('reader', "select private.before_user_created('{}')"), DENIED);
});
test('finished needs a date and a proof', async () => {
  const put = data => db.query("insert into public.documents (collection, id, data) values ('features', $1, $2)", ['F-' + Math.random().toString(36).slice(2), data]), proofs = [{ type: 'pr', ref: '1' }];
  await refused(put({ status: 'terminee' }), /date and a proof/); await refused(put({ status: 'terminee', finishedAt: '2026-01-02', proofs: [] }), /date and a proof/); await refused(put({ status: 'terminee', proofs }), /date and a proof/);
  await refused(put({ status: 'en_cours', tasks: { a: { status: 'terminee' } } }), /finished task/); await refused(put({ status: 'fini' }), /unknown status/); await refused(put({}), /unknown status/);
  await put({ status: 'terminee', finishedAt: '2026-01-02', proofs });
});
test('every change is recorded, and the record cannot be erased', async () => {
  const count = async () => (await db.query('select count(*)::int n from private.changes')).rows[0].n, was = await count();
  await db.exec("update public.documents set data = data || '{\"short\": \"Autre\"}' where collection = 'missions' and id = 'm01'");
  const last = (await db.query('select * from private.changes order by n desc limit 1')).rows[0]; assert.equal(await count(), was + 1); assert.equal(last.key, 'missions/m01'); assert.equal(last.new.short, 'Autre'); assert.notEqual(last.old.short, 'Autre');
  assert.equal((await db.query("select version from public.documents where id = 'm01'")).rows[0].version, 2);
  for (const sql of ['delete from private.changes', "update private.changes set what = ''", 'truncate private.changes', 'truncate public.documents', "delete from public.documents where collection = 'history'", "update public.documents set data = '{}' where collection = 'history'", "update public.documents set data = '{}' where collection = 'originals'"]) await refused(db.exec(sql), /not allowed|cannot be/);
});
test('a backup restores the project exactly, and never over another one', async () => {
  const copy = (await as('tracker_backup', 'select private.export() r'))[0].r; await refused(as('tracker_backup', 'select * from public.documents'), DENIED);
  const other = await database(); await other.query('select private.restore($1)', [JSON.parse(JSON.stringify(copy))]); const back = (await other.query('select private.export() r')).rows[0].r;
  assert.deepEqual(back.documents, copy.documents); assert.deepEqual(back.members, copy.members); assert.equal(back.changes.at(-1).what, 'restore');
  const plain = l => l.map(({ n, ...x }) => x); assert.deepEqual(plain(back.changes.filter(c => c.what.startsWith('document'))), plain(copy.changes.filter(c => c.what.startsWith('document'))));
  await refused(db.query('select private.restore($1)', [copy]), /already holds a project/); await refused(other.query("select private.restore('{}')"), /unknown backup format/);
});
test('a damaged backup is refused, without showing its content', async () => {
  const good = () => fromProject(structuredClone(sample)); assert.ok(await verify(good()) > 30);
  const twice = good(); twice.documents.push(twice.documents[0]); await refused(verify(twice), /duplicate key/); await refused(verify({ ...good(), documents: [] }), /empty/);
});
