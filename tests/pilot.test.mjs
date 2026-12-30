// The limited way to write: who may use it, what it refuses, and that a failed update leaves nothing behind.
import { test, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { database } from './helpers/database.mjs';
import { fromProject } from '../scripts/backup.mjs';
const uuid = n => `00000000-0000-4000-8000-00000000000${n}`, TOOL = '11111111-2222-4333-8444-555555555555', OTHER = '99999999-2222-4333-8444-555555555555';
const PEOPLE = { owner: 1, reader: 2, stranger: 3 }, sample = JSON.parse(await readFile(new URL('../site/demo/project.json', import.meta.url), 'utf8'));
const DAY = new Date().toISOString().slice(0, 10), LATER = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), PROOF = [{ type: 'pr', ref: '12', date: DAY }];
let db;
/** Runs one request the way Supabase does. `tool` is the application that signed in with this person's account. */
const as = async ([who, tool], sql, args) => {
  await db.exec('savepoint ask');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uuid(PEOPLE[who]), role: 'authenticated', ...(tool && { client_id: tool }) })]);
    await db.exec('set local role authenticated'); const { rows } = await db.query(sql, args); await db.exec('reset role; release savepoint ask'); return rows;
  } catch (e) { await db.exec('rollback to savepoint ask; reset role'); throw e; }
};
const pilot = ['owner', TOOL];
const write = (operations, event = null, dry = false, who = pilot) => as(who, 'select public.pilot_write($1, $2, $3) r', [JSON.stringify(operations), event && JSON.stringify(event), dry]).then(r => r[0].r);
const refused = (p, re, code) => assert.rejects(p, e => (assert.match(e.message, re), code && assert.equal(e.code, code), true));
const doc = async path => { const [c, id] = path.split('/'); return (await db.query('select data, version from public.documents where collection = $1 and id = $2', [c, id])).rows[0]; };
const version = async path => (await doc(path)).version;
const change = async (target, set, more) => ({ do: 'change', target, version: await version(target), set, ...more });
const everything = async () => JSON.stringify((await db.query('select * from public.documents order by collection, id')).rows) + (await db.query('select count(*) from private.changes')).rows[0].count;
const event = (text = 'Export du catalogue livré', more) => ({ kind: 'terminee', text, mission: 'm03', item: 'RES-2', ...more });

before(async () => {
  db = await database();
  await db.exec("insert into private.members (email, role) values ('owner@example.com', 'owner'), ('reader@example.com', 'reader')");
  for (const [who, n] of Object.entries(PEOPLE)) await db.query('insert into auth.identities values ($1, $2, $3, now())', [uuid(n), 'github', { email: who + '@example.com', email_verified: true }]);
  await db.query('select private.restore($1)', [fromProject(sample)]); await db.query('insert into private.pilots values ($1)', [TOOL]);
});
beforeEach(() => db.exec('begin')); afterEach(() => db.exec('rollback')); // each test starts from the same project

test('only the approved tool, with the owner’s account, writes', async () => {
  const op = [await change('features/RES-2', { notes: 'Essai' })], was = await everything();
  for (const who of [['owner'], ['owner', OTHER], ['owner', 'x'], ['reader'], ['reader', TOOL], ['stranger'], ['stranger', TOOL]]) {
    await refused(write(op, null, false, who), /pilot only/, '42501'); await refused(write(op, null, true, who), /pilot only/, '42501'); assert.deepEqual((await as(who, 'select public.pilot_me() r'))[0].r, { pilot: false }, who.join());
  }
  for (const role of ['anon', 'service_role']) { await db.exec(`savepoint s; set local role ${role}`); await refused(db.query("select public.pilot_write('[]')"), /permission denied/); await db.exec('rollback to savepoint s; reset role'); }
  assert.equal(await everything(), was); assert.deepEqual((await as(pilot, 'select public.pilot_me() r'))[0].r, { pilot: true }); assert.equal((await write(op)).written, true);
});
test('another tool reads nothing, even with the owner’s account; the approved one reads the project', async () => {
  const read = who => as(who, 'select id from public.documents').then(r => r.length);
  assert.ok(await read(pilot) > 30); assert.ok(await read(['owner']) > 30); assert.ok(await read(['reader']) > 30);
  for (const who of [['owner', OTHER], ['owner', ''], ['reader', OTHER], ['reader', TOOL], ['stranger', TOOL]]) assert.equal(await read(who), who[1] === '' ? await read(['owner']) : 0, who.join());
  assert.deepEqual((await as(['owner', OTHER], 'select public.access_me() r'))[0].r, { allowed: false, owner: false });
});
test('the pilot does not manage people, and has no other way to write', async () => {
  for (const sql of ['select public.access_list()', "select public.access_add('new@example.com')", "select public.access_remove('reader@example.com')"]) { await refused(as(pilot, sql), /owner only/); }
  assert.equal((await as(['owner'], 'select public.access_list() r'))[0].r.length, 2, 'the owner still does, on the site');
  for (const sql of ["insert into public.documents (collection, id, data) values ('missions', 'x', '{}')", "update public.documents set data = '{}'", 'delete from public.documents', 'select * from private.pilots', `insert into private.pilots values ('${OTHER}')`, 'select private.gaps()', "select private.restore('{}')", 'select * from private.changes'])
    await refused(as(pilot, sql), /permission denied/);
});
test('a removed tool stops at once, with the same session', async () => {
  await write([await change('features/RES-2', { notes: 'Avant' })]); await db.exec('delete from private.pilots');
  await refused(write([await change('features/RES-2', { notes: 'Après' })]), /pilot only/); assert.equal((await as(pilot, 'select * from public.documents')).length, 0);
});
test('finishing a feature writes its date, its proof and the history together', async () => {
  const was = (await db.query('select max(n) n from private.changes')).rows[0].n, v = await version('features/RES-2');
  const r = await write([await change('features/RES-2', { status: 'terminee', startedAt: DAY, finishedAt: DAY, summary: null }, { proofs: PROOF })], event());
  const { data } = await doc('features/RES-2'); assert.equal(data.status, 'terminee'); assert.deepEqual(data.proofs, PROOF); assert.equal('summary' in data, false); assert.ok(data.title);
  assert.equal(r.versions['features/RES-2'], v + 1); assert.deepEqual(r.operations[0].changes.finishedAt, { from: null, to: DAY });
  const h = r.operations[1]; assert.match(h.target, /^history\/h-\d{8}T\d{4}$/); assert.deepEqual((await doc(h.target)).data, h.changes); assert.match(h.changes.at, /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  const rows = (await db.query('select who, key from private.changes where n > $1 order by n', [was])).rows; assert.deepEqual(rows.map(x => x.who), ['pilot', 'pilot']); assert.equal(rows[0].key, 'features/RES-2');
});
test('a trial says what would change and writes nothing', async () => {
  const was = await everything(), op = [await change('features/RES-2', { status: 'en_cours', startedAt: DAY })];
  const r = await write(op, event('Export commencé', { kind: 'demarree' }), true); assert.equal(r.written, false); assert.equal(r.operations[0].changes.status.to, 'en_cours'); assert.equal(r.operations.length, 2); assert.equal('versions' in r, false);
  assert.equal(await everything(), was); await refused(write([await change('features/RES-2', { status: 'fini' })], null, true), /not valid/); assert.equal((await write(op)).written, true);
});
test('two changes prepared from the same reading do not overwrite each other', async () => {
  const first = await change('features/RES-2', { notes: 'Première' }), second = await change('features/RES-2', { notes: 'Seconde' });
  await write([first]); await refused(write([second]), /changed since it was read/, 'PT409'); assert.equal((await doc('features/RES-2')).data.notes, 'Première');
  const missing = { ...second }; delete missing.version; await refused(write([missing]), /changed since/); await refused(write([{ ...second, version: String(await version('features/RES-2')) }]), /changed since/);
  await write([await change('features/RES-2', { notes: 'Seconde' })]);
  const v = await version('registers/decisions'), both = id => ({ do: 'change', target: 'registers/decisions/items/' + id, version: v, set: { notes: 'Vu' } }); // two items of one document, in one update
  await write([both('DEC-2'), both('DEC-3')]); const { items } = (await doc('registers/decisions')).data; assert.equal(items['DEC-2'].notes, 'Vu'); assert.equal(items['DEC-3'].notes, 'Vu'); assert.ok(items['DEC-1'].title);
});
test('an update that fails at the end leaves nothing of its beginning', async () => {
  const was = await everything(), good = await change('features/RES-2', { notes: 'Bonne' }), more = await change('features/RES-3', { notes: 'Bonne aussi' });
  for (const [ops, ev, re] of [[[good, more, await change('features/BOR-1', { status: 'fini' })], null, /not valid/], [[good, { ...more, version: 99 }], null, /changed since/], [[good, more], event('Trop tard', { at: LATER + 'T10:00:00Z' }), /not in the future/], [[good, more], event('x', { mission: 'm99' }), /unknown mission/],
    [[good, await change('features/BOR-1', { status: 'terminee', finishedAt: DAY }, { proofs: PROOF })], null, /event for the history is needed/]]) { await refused(write(ops, ev), re); assert.equal(await everything(), was); }
});
test('finished means finished: date, proof, tasks, and nothing blocked', async () => {
  const end = { status: 'terminee', finishedAt: DAY };
  await refused(write([await change('features/RES-2', end)], event()), /proof/); await refused(write([await change('features/RES-2', { status: 'terminee' }, { proofs: PROOF })], event()), /date/);
  await refused(write([await change('features/RES-2', { ...end, finishedAt: LATER }, { proofs: PROOF })], event()), /value of finishedAt is not valid/);
  await refused(write([await change('features/RES-2', { ...end, blocked: { reason: 'Attente' } }, { proofs: PROOF })], event()), /cannot stay blocked/); await refused(write([await change('features/RES-2', { finishedAt: DAY })]), /not finished/);
  await refused(write([await change('features/RES-2', { ...end, startedAt: DAY, finishedAt: '2025-01-02' }, { proofs: PROOF })], event()), /ends before it starts/);
  await refused(write([await change('features/RES-1', end, { proofs: PROOF })], event()), /this task is not: annuler/); await refused(write([await change('missions/m03', { finishedAt: DAY })], event()), /this feature is not/);
  const v = await version('features/RES-1'), task = id => ({ do: 'change', target: 'features/RES-1/tasks/' + id, version: v, set: end, proofs: PROOF });
  await write([{ do: 'change', target: 'features/RES-1', version: v, set: { ...end, blocked: null }, proofs: PROOF }, task('avis'), task('annuler')], event('Réservation livrée', { item: 'RES-1' })); // whatever the order
  await refused(write([{ do: 'add', target: 'features/RES-1/tasks/suite', set: { title: 'Suite', status: 'a_faire' } }]), /this task is not: suite/);
  const d = (await doc('registers/decisions')).data; assert.notEqual(d.items['DEC-2'].status, 'decidee');
  const reg = async (path, set) => ({ do: 'change', target: path, version: await version(path.split('/').slice(0, 2).join('/')), set });
  await refused(write([await reg('registers/decisions/items/DEC-2', { status: 'decidee' })], event('Choisi', { kind: 'decision' })), /needs its date/); await write([await reg('registers/decisions/items/DEC-2', { status: 'decidee', decidedAt: DAY })], event('Choisi', { kind: 'decision', item: 'DEC-2' }));
  await refused(write([await reg('registers/gates/items/G1/conditions/G1-1', { status: 'remplie', actualDate: null })], event('Condition remplie', { kind: 'validee' })), /needs its date/);
  await refused(write([await reg('registers/tests/items/T-04', { status: 'reussi', executedAt: DAY })], event('Test réussi', { kind: 'validee' })), /its proof/);
});
test('reopening something finished needs a reason, which stays with the former date', async () => {
  await db.exec("update public.documents set data = data - 'finishedAt' where collection = 'missions' and id in ('m01', 'm02')"); const before = (await doc('features/CPT-2')).data, back = (set, more) => change('features/CPT-2', { status: 'en_cours', ...set }, more);
  for (const more of [{}, ...['', ' ', 5, 'a\nb', 'x'.repeat(601)].map(reason => ({ reason }))]) await refused(write([await back({}, more)]), /reason is needed/, 'PT422');
  await refused(write([await change('features/RES-2', { notes: 'x' }, { reason: 'x' })]), /only for reopening/); await refused(write([await change('features/CPT-2', { reopened: [] })]), /reopened cannot be written/); await refused(write([await back({ finishedAt: DAY }, { reason: 'x' })]), /not finished/);
  await write([await back({}, { reason: 'Le rappel part trop tard' })]); const now = (await doc('features/CPT-2')).data; assert.equal('finishedAt' in now, false); assert.deepEqual(now.reopened, [{ at: DAY, reason: 'Le rappel part trop tard', finishedAt: before.finishedAt }]); assert.deepEqual(now.proofs, before.proofs);
  await write([await change('features/CPT-2', { status: 'terminee', finishedAt: DAY })], event('Rappels corrigés', { mission: 'm02', item: 'CPT-2' })); await write([await back({}, { reason: 'Encore' })]); assert.deepEqual((await doc('features/CPT-2')).data.reopened.map(r => r.reason), ['Le rappel part trop tard', 'Encore']);
  const v = await version('features/CAT-2'), op = (target, status, reason) => ({ do: 'change', target, version: v, set: { status }, reason }), task = op('features/CAT-2/tasks/index', 'a_faire', 'Index incomplet');
  await refused(write([task]), /finished, but this task is not: index/); await write([task, op('features/CAT-2', 'en_cours', 'Index à refaire')]); const f = (await doc('features/CAT-2')).data; assert.equal(f.tasks.index.reopened[0].reason, 'Index incomplet'); assert.equal(f.reopened[0].reason, 'Index à refaire');
});
test('a comment is dated by the database, added to the others, and never changed', async () => {
  const say = async (target, comment, more) => write([{ do: 'change', target, version: await version(target.split('/').slice(0, 2).join('/')), comment, ...more }]), was = (await doc('features/RES-2')).data;
  await say('features/RES-2', 'Premier'); await say('features/RES-2', 'Second\nsur deux lignes', { set: { priority: 'haute' } }); const { comments, priority, ...rest } = (await doc('features/RES-2')).data;
  assert.deepEqual(comments.map(c => c.text), ['Premier', 'Second\nsur deux lignes']); for (const c of comments) { assert.deepEqual(Object.keys(c).sort(), ['at', 'text']); assert.match(c.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/); } assert.equal(priority, 'haute'); delete was.priority; assert.deepEqual(rest, was);
  for (const t of ['missions/m03', 'features/CAT-1', 'features/RES-1/tasks/annuler', ...['decisions/items/DEC-1', 'gates/items/G1/conditions/' + Object.keys((await doc('registers/gates')).data.items.G1.conditions)[0], 'tests/items/T-01', 'risks/items/R-1', 'lots/items/L1'].map(x => 'registers/' + x)]) { const r = await say(t, 'Remarque'); assert.equal(r.operations[0].changes.comments.to.at(-1).text, 'Remarque', t); }
  for (const bad of ['', '  ', 5, null, {}, 'x'.repeat(2001)]) await refused(say('features/RES-2', bad), /2000 characters/, 'PT422'); await refused(say('meta/state', 'x'), /on an item/, 'PT422');
  for (const v of [[], null, [{ at: DAY, text: 'faux' }]]) await refused(write([await change('features/RES-2', { comments: v })]), /comments/); assert.equal((await doc('features/RES-2')).data.comments.length, 2);
  const b = await everything(); assert.equal((await write([{ do: 'change', target: 'features/RES-2', version: await version('features/RES-2'), comment: 'Essai' }], null, true)).written, false); assert.equal(await everything(), b);
  await refused(write([{ do: 'change', target: 'features/RES-2', version: await version('features/RES-2'), comment: 'x' }], null, false, ['reader']), /pilot only/, '42501');
});
test('a mission stays finished only with all its features', async () => refused(write([await change('features/CPT-2', { status: 'en_cours' }, { reason: 'x' })]), /this feature is not: CPT-2/));
test('work that starts needs its start date, without blocking what already lacks it', async () => {
  for (const status of ['en_cours', 'a_valider']) await refused(write([await change('features/RES-2', { status })]), /needs its start date/, 'PT422'); await refused(write([await change('features/RES-2', { status: 'en_cours', startedAt: LATER })]), /not valid/);
  await write([await change('features/RES-2', { status: 'en_cours', startedAt: DAY })]); await refused(write([await change('features/RES-2', { startedAt: null })]), /needs its start date/); await refused(write([{ do: 'add', target: 'features/BOR-1/tasks/ecran', set: { title: 'Écran', status: 'en_cours' } }]), /needs its start date/);
  await db.exec("update public.documents set data = data || '{\"status\": \"en_cours\"}' where collection = 'features' and id = 'RES-3'"); await write([await change('features/RES-3', { notes: 'Ancienne' })]); await write([await change('features/RES-3', { status: 'a_valider' })]); await write([await change('features/RES-3', { status: 'terminee', finishedAt: DAY }, { proofs: PROOF })], event('Retrait livré', { item: 'RES-3' }));
});
test('the record of an item: what changed, with its reason, and never who', async () => {
  const read = (target, who = ['reader']) => as(who, 'select public.item_changes($1) r', [target]).then(r => r[0].r); assert.deepEqual(await read('features/RES-2'), { changes: [], more: false });
  await write([await change('features/RES-2', { notes: 'Une' })]); await write([await change('features/RES-2', { notes: null, status: 'en_cours', startedAt: DAY })]); await write([{ do: 'add', target: 'features/RES-2/tasks/ecran', set: { title: 'Écran', status: 'a_faire' } }]); await write([await inside('features/RES-2/tasks/ecran', { notes: 'x' })]);
  const { changes } = await read('features/RES-2'); assert.deepEqual(changes.map(c => [c.kind, c.part ?? '', Object.keys(c.fields || {}).sort().join()]), [['changed', 'ecran', 'notes'], ['added', 'ecran', ''], ['changed', '', 'notes,startedAt,status'], ['changed', '', 'notes']]);
  assert.deepEqual(changes[3].fields, { notes: { from: null, to: 'Une' } }); assert.deepEqual(changes[2].fields.notes, { from: 'Une', to: null }); assert.equal(changes[0].title, 'Écran');
  await write([await inside('registers/decisions/items/DEC-2', { notes: 'Vu' })]); assert.equal((await read('registers/decisions/items/DEC-2')).changes.length, 1); assert.deepEqual((await read('registers/decisions/items/DEC-3')).changes, [], 'its neighbours did not change');
  await write([await inside('registers/gates/items/G1/conditions/G1-1', { status: 'en_cours' })]); assert.equal((await read('registers/gates/items/G1')).changes[0].part, 'G1-1'); await write([{ do: 'add', target: 'missions/m06', set: { title: 'Suite', size: 1 } }]); assert.equal((await read('missions/m06')).changes[0].kind, 'added');
  assert.doesNotMatch(JSON.stringify([await read('features/RES-2'), await read('registers/gates/items/G1')]), /@|"who"|postgres|pilot/);
});
test('the record is closed to everyone who does not read the project, and to the access list', async () => {
  for (const who of [['stranger'], ['owner', OTHER], ['reader', TOOL]]) await refused(as(who, "select public.item_changes('features/RES-2')"), /not authorised/, '42501');
  for (const role of ['anon', 'service_role']) { await db.exec(`savepoint s; set local role ${role}`); await refused(db.query("select public.item_changes('features/RES-2')"), /permission denied/); await db.exec('rollback to savepoint s; reset role'); }
  for (const target of ['reader@example.com', 'originals/roadmap', 'history/h-1', 'meta/state', 'features/RES-1/tasks/avis', 'registers/decisions', 'registers/autre/items/x', 'features/%', "features/x' or 1=1", '', null]) await refused(as(['owner'], 'select public.item_changes($1)', [target]), /no record of changes/, 'PT422');
});
test('a long record is cut to the last hundred changes', async () => {
  await db.exec("do $$ begin for i in 1..105 loop update public.documents set data = data || jsonb_build_object('notes', i::text) where collection = 'features' and id = 'RES-2'; end loop; end $$"); const r = (await as(['reader'], "select public.item_changes('features/RES-2') r"))[0].r; assert.equal(r.changes.length, 100); assert.equal(r.more, true); assert.equal(r.changes[0].fields.notes.to, '105');
});
test('adding a feature, a task or a risk', async () => {
  const v = await version('features/BOR-1');
  await write([{ do: 'add', target: 'features/OUV-2', set: { title: 'Rappels', status: 'a_faire', mission: 'm05', deps: ['OUV-1'] } }, { do: 'add', target: 'features/BOR-1/tasks/ecran', version: v, set: { title: 'Écran', status: 'a_faire' } },
    { do: 'add', target: 'registers/risks/items/R-9', set: { title: 'Retard', status: 'ouvert', probability: 2, impact: 3 } }]);
  const f = (await doc('features/OUV-2')).data, orders = (await db.query("select (data ->> 'order')::int n from public.documents where collection = 'features'")).rows.map(r => r.n); assert.equal(f.order, Math.max(...orders)); assert.equal(orders.filter(o => o === f.order).length, 1);
  assert.equal((await doc('features/BOR-1')).data.tasks.ecran.order, 1); assert.equal((await doc('registers/risks')).data.items['R-9'].order, 4);
  for (const [op, re] of [[{ target: 'features/OUV-2', set: { title: 'x', status: 'a_faire', mission: 'm05' } }, /already exists/], [{ target: 'features/BOR-1/tasks/ecran', set: { title: 'x', status: 'a_faire' } }, /already exists/], [{ target: 'features/N-1', set: { title: 'x', status: 'a_faire' } }, /mission is needed/],
    [{ target: 'features/N-1', set: { title: 'x', status: 'a_faire', mission: 'm99' } }, /mission does not exist/], [{ target: 'features/N-1/tasks/a', set: { title: 'x', status: 'a_faire' } }, /does not exist/], [{ target: 'missions/m06', set: { title: 'x' } }, /size is needed/], [{ target: 'missions/m03', set: { title: 'x', size: 1 } }, /already exists/], [{ target: 'missions/m06', set: { title: 'x', size: 4 } }, /not valid/], [{ target: 'meta/state', set: { sheet: null } }, /cannot be added/], [{ target: 'registers/rules/items/x', set: { title: 'x' } }, /text is needed/], [{ target: 'registers/risks/items/R-10', set: { title: 'x', status: 'ouvert' } }, /probability is needed/],
    [{ target: 'registers/gates/items/G9/conditions/G9-1', set: { title: 'x', status: 'a_remplir' } }, /parent does not exist/], [{ target: 'features/N-1', set: { title: 'x', status: 'a_faire', mission: 'm05', deps: ['RES-99'] } }, /unknown: RES-99/]]) await refused(write([{ do: 'add', ...op }]), re);
});
const inside = async (path, set) => ({ do: 'change', target: path, version: await version(path.split('/').slice(0, 2).join('/')), set });
test('adding a mission, a lot and a rule', async () => {
  await write([{ do: 'add', target: 'missions/m06', set: { title: 'Suite', size: 2, deps: ['m05'] } }, { do: 'add', target: 'registers/lots/items/L6', set: { title: 'Suite', plannedText: 'À définir' } }, { do: 'add', target: 'registers/rules/items/dates', set: { title: 'Dates', text: 'Une ligne.\nUne autre.' } },
    { do: 'add', target: 'features/SUI-1', set: { title: 'Premier pas', status: 'a_faire', mission: 'm06', lot: 'L6', deps: ['L6', 'L3'] } }]);
  const m = (await doc('missions/m06')).data; assert.equal(m.order, 6); assert.equal(m.size, 2); assert.equal((await doc('registers/lots')).data.items.L6.order, 5);
  await refused(write([await change('missions/m06', { size: 3 })]), /size cannot be written/); await refused(write([await change('features/SUI-1', { deps: ['L99'] })]), /unknown: L99/); await refused(write([await inside('registers/rules/items/dates', { text: null })]), /cannot be removed/);
  await write([await change('features/SUI-1', { deps: ['L5'] })]); // a lot named by a feature is known, even without a record
  await refused(write([{ do: 'add', target: 'missions/m07', set: { title: 'Finie', size: 1, finishedAt: DAY } }]), /event for the history/);
});
test('milestones: one more, moved or reached, never lost', async () => {
  const was = (await doc('meta/state')).data.milestones, more = { date: LATER, label: 'Bilan', done: false }, set = async milestones => write([await change('meta/state', { milestones })]);
  await set([...was, more]); assert.equal((await doc('meta/state')).data.milestones.length, was.length + 1); await set([...was, { ...more, date: DAY, done: true }]);
  for (const list of [was, [...was, { ...more, label: 'Autre' }]]) await refused(set(list), /cannot be removed or renamed/);
  for (const list of [[], 'x', [...was, more, more], [...was, { ...more, date: 'demain' }], [...was, { ...more, label: '' }], [...was, { ...more, done: 'oui' }], [...was, { ...more, who: 'x' }], [...was, 1], null]) await refused(set(list), /not valid|cannot be removed/);
});
test('every status of the planning, and a gate that only the last step opens', async () => {
  const g = id => 'registers/gates/items/G1/conditions/' + id, ev = event('Porte G1', { kind: 'validee', item: 'G1' });
  for (const status of ['en_cours', 'bloquee', 'a_remplir']) await write([await inside(g('G1-1'), { status })]);
  await refused(write([await inside(g('G1-2'), { status: 'franchie' })], ev), /its gate is not open/); await refused(write([await inside(g('G1-1'), { status: 'franchie' })], ev), /needs its date/);
  const v = await version('registers/gates'), open = (id, more) => ({ do: 'change', target: g(id), version: v, set: { status: 'franchie', ...more } });
  await refused(write([open('G1-1', { actualDate: DAY }), open('G1-2')]), /event for the history/); await write([open('G1-1', { actualDate: DAY }), open('G1-2')], ev);
  await write([await inside('registers/tests/items/T-04', { status: 'implemente' })]); await write([await inside('registers/decisions/items/DEC-2', { status: 'non_arbitree', actionStatus: 'en_cours' })]);
  await refused(write([await inside('registers/decisions/items/DEC-2', { actionStatus: 'non_arbitree' })]), /not valid/); const risk = (await doc('registers/risks')).data.items; for (const status of ['surveille', 'survenu', 'ferme']) await write([await inside('registers/risks/items/' + Object.keys(risk)[0], { status })]);
});
test('what cannot be written', async () => {
  for (const [set, re] of [[{ order: 1 }, /order cannot be written/], [{ mission: 'm01' }, /mission cannot be/], [{ tasks: {} }, /tasks cannot be/], [{ proofs: [] }, /proofs cannot be/], [{ sourceId: 'x' }, /cannot be/], [{ title: null }, /cannot be removed/], [{ status: null }, /cannot be removed/], [{ tasks: null }, /cannot be removed/], [{ proofs: null }, /cannot be removed/],
    [{ title: '' }, /not valid/], [{ title: '  ' }, /not valid/], [{ title: 'a\nb' }, /not valid/], [{ title: 'x'.repeat(601) }, /not valid/], [{ notes: 'x'.repeat(4001) }, /not valid/], [{ notes: 'a\u001bb' }, /not valid/], [{ title: 5 }, /not valid/], [{ priority: 'urgente' }, /not valid/], [{ targetEnd: '2026-02-31' }, /not valid/], [{ targetEnd: 'demain' }, /not valid/],
    [{ deps: 'RES-1' }, /not valid/], [{ deps: ['a b'] }, /not valid/], [{ deps: [1] }, /not valid/], [{ blocked: {} }, /not valid/], [{ blocked: { reason: 'x', who: 'y' } }, /not valid/], [{ blocked: 'oui' }, /not valid/], [{ status: ['en_cours'] }, /not valid/]]) await refused(write([await change('features/RES-2', set)]), re, 'PT422');
  for (const target of ['history/h-20260101T1000', 'originals/roadmap', 'missions', 'missions/m01/deps', 'features/RES-1/proofs', 'registers/decisions', 'registers/gates/items/G1', 'meta/other', '../x', 'features/a b', '', null]) await refused(write([{ do: 'change', target, version: 1, set: { title: 'x' } }]), /target cannot be written/);
  for (const op of [{ do: 'delete', target: 'features/RES-2' }, { target: 'features/RES-2' }, { ...await change('features/RES-2', { notes: 'x' }), force: true }, 'x', null]) await refused(write([op]), /an operation is made of/);
  await refused(write([await change('features/RES-2', {})]), /nothing changes/); await refused(write([]), /nothing to write/); await refused(write({}), /list of 50/); await refused(write(Array(51).fill({})), /list of 50/); await refused(write([await change('features/NOPE', {}).catch(() => ({ do: 'change', target: 'features/NOPE', version: 1, set: { notes: 'x' } }))]), /does not exist/);
  for (const proofs of [[], {}, [{ type: 'mail', ref: 'x' }], [{ type: 'pr' }], [{ type: 'pr', ref: '1', by: 'x' }], [{ type: 'pr', ref: '1', date: LATER }]]) await refused(write([await change('features/RES-2', {}, { proofs })]), /proof/);
  await write([await change('features/RES-2', {}, { proofs: PROOF })]); await refused(write([await change('features/RES-2', {}, { proofs: PROOF })]), /already there/);
  await refused(write([await change('missions/m03', { size: 3 })]), /size cannot be/); await refused(write([await change('meta/state', { project: 'x' })]), /project cannot be/);
  await write([await change('meta/state', { sheet: { done: 3, total: 9, at: DAY + 'T00:00:00Z' } })]); await refused(write([await change('meta/state', { sheet: { done: 10, total: 9, at: DAY + 'T00:00:00Z' } })]), /not valid/);
});
test('the history gets one line per event, never twice, never in the future', async () => {
  const at = DAY + 'T00:00:00Z', a = await write([], event('Un', { at })), b = await write([], event('Deux', { at })), key = r => r.operations[0].target; assert.equal(key(b), key(a) + '-2');
  await refused(write([], event('Un', { at })), /already in the history/, 'PT409');
  for (const bad of [{ kind: 'autre' }, { text: 'a\nb' }, { text: '' }, { at: 'hier' }, { at: '2026-02-31T10:00:00Z' }, { who: 'x' }, { item: 'a b' }]) await refused(write([], event('Trois', bad)), /event/);
});
test('an old gap does not block an unrelated update, a new one does', async () => {
  await db.exec("update public.documents set data = data || '{\"deps\": [\"ANCIEN\"]}' where collection = 'features' and id = 'BOR-2'"); await write([await change('features/RES-2', { notes: 'Libre' })]);
  await refused(write([await change('features/RES-2', { deps: ['INCONNU'] })]), /unknown: INCONNU/);
});

test('a word of the glossary needs its full form, its description and its context', async () => {
  const term = (id, set) => ({ do: 'add', target: 'registers/glossary/items/' + id, set }), full = { title: 'Interface', text: 'Relie deux logiciels.', context: 'Catalogue' };
  for (const k of Object.keys(full)) { const { [k]: _, ...rest } = full; await refused(write([term('API', rest)]), new RegExp(k + ' is needed')); }
  await refused(write([term('API', { ...full, status: 'a_faire' })]), /status cannot be written/); await write([term('API', full)]); await refused(write([term('API', full)]), /already exists/);
  await refused(write([{ do: 'change', target: 'registers/glossary/items/API', version: await version('registers/glossary'), set: { context: null } }]), /cannot be removed/);
  await refused(write([await change('features/RES-2', { deps: ['API'] })]), /unknown: API/); // a word is not an item that a work can wait for
});
test('the first word creates the glossary, a trial leaves nothing', async () => {
  await db.exec("select set_config('session_replication_role', 'replica', true); delete from public.documents where collection = 'registers' and id = 'glossary'; select set_config('session_replication_role', 'origin', true)");
  const first = [{ do: 'add', target: 'registers/glossary/items/QR', set: { title: 'a', text: 'b', context: 'c' } }];
  await write(first, null, true); assert.equal(await doc('registers/glossary'), undefined); await write(first); assert.equal((await doc('registers/glossary')).data.items.QR.title, 'a');
});

// ---------- list of the day
const TOMORROW = new Date(Date.now() + 864e5).toISOString().slice(0, 10), YESTERDAY = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const plan = (items, day = DAY, who = pilot) => as(who, 'select public.pilot_day($1, $2) r', [day, JSON.stringify(items)]).then(r => r[0].r);
test('the list of the day: written by the approved tool only, read by the owner only', async () => {
  const items = [{ target: 'features/RES-2', note: 'Livrer l’export' }], was = await everything();
  for (const who of [['owner'], ['owner', OTHER], ['reader'], ['reader', TOOL], ['stranger'], ['stranger', TOOL]]) await refused(plan(items, DAY, who), /pilot only/, '42501');
  assert.deepEqual(await plan(items), { day: DAY, items: 1, left: [] }); assert.equal(await everything(), was, 'the project and its record do not change');
  for (const [who, n] of [[['owner'], 1], [pilot, 1], [['reader'], 0], [['stranger'], 0], [['owner', OTHER], 0], [['reader', TOOL], 0]]) assert.equal((await as(who, 'select * from public.days')).length, n, who.join());
  for (const who of [['owner'], pilot, ['reader']]) for (const sql of ["insert into public.days values ('2030-01-01', '[]')", "update public.days set items = '[]'", 'delete from public.days']) await refused(as(who, sql), /permission denied/, '42501');
  for (const role of ['anon', 'service_role']) { await db.exec(`savepoint ask; set local role ${role}`); await refused(db.query('select * from public.days'), /permission denied/); await db.exec('rollback to savepoint ask'); }
  assert.doesNotMatch(JSON.stringify((await db.query('select private.export() e')).rows[0].e), /Livrer l’export/, 'not in the backup');
});
test('the list of the day: what is refused leaves the last list in place', async () => {
  await plan([{ target: 'features/RES-2' }]); const one = { target: 'features/RES-2' }, done = (await db.query("select id from public.documents where collection = 'features' and data ->> 'status' = 'terminee' limit 1")).rows[0].id;
  for (const [items, re, day] of [[null, /list of 5/], [{}, /list of 5/], [Array(6).fill(one), /list of 5/], [[one, one], /already in the list/], [['x'], /made of target/], [[{ ...one, who: 'x' }], /made of target/], [[{ target: 'missions/m01' }], /a target is/], [[{}], /a target is/], [[{ target: 'features/NOPE' }], /does not exist/], [[{ target: 'features/RES-2/tasks/nope' }], /does not exist/],
    [[{ target: 'features/' + done }], /already finished/], [[{ ...one, note: 'a\nb' }], /one line/], [[{ ...one, note: 'a'.repeat(301) }], /one line/], [[{ ...one, note: 3 }], /one line/], [[one], /today or tomorrow/, YESTERDAY], [[one], /today or tomorrow/, LATER], [[one], /today or tomorrow/, null]]) await refused(plan(items, day === undefined ? DAY : day), re);
  assert.deepEqual((await as(['owner'], 'select items from public.days'))[0].items, [one]);
});
test('the list of the day: written again the same day, and what is left from the day before is named', async () => {
  await plan([{ target: 'features/RES-2' }, { target: 'features/RES-3' }]); await plan([{ target: 'features/RES-3' }, { target: 'features/RES-2' }]); assert.equal((await as(['owner'], 'select * from public.days')).length, 1);
  assert.deepEqual((await plan([{ target: 'features/RES-3' }], TOMORROW)).left, ['features/RES-2']); assert.deepEqual((await plan([], TOMORROW)).left.sort(), ['features/RES-2', 'features/RES-3']);
});
