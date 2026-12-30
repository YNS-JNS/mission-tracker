// The pilot server: what it answers to the assistant, and what it refuses before and after asking the database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { handler, TOOLS } from '../supabase/functions/pilot/server.js';
import { rest, token, URL_, TOOL } from './helpers/rest.mjs';
const HERE = URL_ + '/functions/v1/pilot', DAY = new Date().toISOString().slice(0, 10), good = token('owner', TOOL); let base, serve; const logs = [];
before(async () => { base = await rest(); serve = handler({ url: URL_, key: 'sb_publishable_test', fetch: base.fetch, log: l => logs.push(l) }); }); after(() => base.db.close());
const send = (body, { headers = {}, auth = good, method = 'POST', path = '/pilot' } = {}) => serve(new Request('http://edge' + path, { method, headers: { ...(auth && { authorization: 'Bearer ' + auth }), 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) }) }));
const rpc = (method, params, id = 1) => ({ jsonrpc: '2.0', id, method, ...(params && { params }) });
const call = async (name, args = {}, opt) => { const { result } = await (await send(rpc('tools/call', { name, arguments: args }), opt)).json(); return { error: result.isError, text: result.content[0].text, get data() { return JSON.parse(result.content[0].text); } }; };
const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
const modern = (method, params = {}, headers = {}) => send(rpc(method, { ...params, _meta: META }), { headers: { 'mcp-protocol-version': '2026-07-28', 'mcp-method': method, ...(params.name && { 'mcp-name': params.name }), ...headers } });

test('without a sign-in, the answer says where to sign in, and the database is not asked', async () => {
  const was = base.calls.length;
  for (const auth of ['', 'sb_secret_x', 'a.b']) for (const method of ['POST', 'GET']) { const r = await send(rpc('tools/list'), { auth, method }); assert.equal(r.status, 401); assert.match(r.headers.get('www-authenticate'), new RegExp(`resource_metadata="${HERE}/\\.well-known/oauth-protected-resource"`)); }
  assert.equal(base.calls.length, was);
  const m = await send(null, { auth: '', method: 'GET', path: '/pilot/.well-known/oauth-protected-resource' }); assert.equal(m.status, 200); const body = await m.json(); assert.equal(body.resource, HERE); assert.deepEqual(body.authorization_servers, [URL_ + '/auth/v1']);
});
test('a false or expired token must sign in again', async () => { const r = await send(rpc('tools/list'), { auth: token('owner', TOOL, 'forged') }); assert.equal(r.status, 401); assert.match(r.headers.get('www-authenticate'), /invalid_token/); });
test('only the approved application of the owner gets an answer', async () => {
  for (const auth of [token('owner'), token('owner', '99999999-2222-4333-8444-555555555555'), token('reader', TOOL), token('stranger', TOOL)]) for (const m of [rpc('initialize', {}), rpc('tools/list'), rpc('tools/call', { name: 'read_project' })]) { const r = await send(m, { auth }), t = await r.text(); assert.equal(r.status, 403); assert.doesNotMatch(t, /RES-1|m01/); }
});
test('a page from another site is refused', async () => { for (const origin of ['https://evil.example', 'null', '', 'https://claude.ai.evil.example']) assert.equal((await send(rpc('tools/list'), { headers: { origin } })).status, 403, origin); assert.equal((await send(rpc('tools/list'), { headers: { origin: 'https://claude.ai' } })).status, 200); });
test('requests that are not well made', async () => {
  for (const [body, status, opt] of [['{', 400], ['null', 400], ['[]', 400], [{ jsonrpc: '1.0', id: 1, method: 'ping' }, 400], [{ jsonrpc: '2.0', id: null, method: 'ping' }, 400], [{ jsonrpc: '2.0', id: {}, method: 'ping' }, 400], ['x'.repeat(300001), 413], [rpc('ping'), 415, { headers: { 'content-type': 'text/plain' } }], [null, 405, { method: 'GET' }], [null, 405, { method: 'DELETE' }], [rpc('tools/list'), 400, { headers: { 'mcp-protocol-version': '1999-01-01' } }]]) assert.equal((await send(body, opt)).status, status, JSON.stringify(body)?.slice(0, 40));
});
test('with a handshake', async () => {
  for (const v of ['2025-11-25', '2025-06-18', '2025-03-26']) assert.equal((await (await send(rpc('initialize', { protocolVersion: v }))).json()).result.protocolVersion, v);
  assert.equal((await (await send(rpc('initialize', { protocolVersion: '2030-01-01' }))).json()).result.protocolVersion, '2025-11-25');
  const n = await send({ jsonrpc: '2.0', method: 'notifications/initialized' }); assert.equal(n.status, 202); assert.equal(await n.text(), '');
  const old = { headers: { 'mcp-protocol-version': '2025-11-25' } }; assert.deepEqual((await (await send(rpc('ping', undefined, 'a'), old)).json()), { jsonrpc: '2.0', id: 'a', result: {} });
  const l = (await (await send(rpc('tools/list'), old)).json()).result; assert.deepEqual(l.tools.map(t => t.name), TOOLS.map(t => t.name)); assert.equal('resultType' in l, false);
  const no = await (await send(rpc('resources/list', undefined, 7), old)).json(); assert.deepEqual([no.id, no.error.code, no.error.message], [7, -32601, 'Method not found']); assert.equal((await (await send(rpc('tools/call', { name: 'constructor' }), old)).json()).error.code, -32602);
});
test('without a handshake', async () => {
  const d = (await (await modern('server/discover')).json()).result; assert.ok(d.supportedVersions.includes('2026-07-28')); assert.equal(d.resultType, 'complete'); assert.equal(typeof d.ttlMs, 'number'); assert.equal(d.cacheScope, 'private'); assert.equal(d._meta['io.modelcontextprotocol/serverInfo'].name, 'mission-tracker');
  assert.equal((await (await modern('tools/list')).json()).result.tools.length, TOOLS.length); assert.equal((await (await modern('tools/call', { name: 'read_project' })).json()).result.isError, false);
  assert.equal((await modern('tools/call', { name: 'read_project' }, { 'mcp-name': '=?base64?cmVhZF9wcm9qZWN0?=' })).status, 200);
  const no = await modern('ping'); assert.equal(no.status, 404); assert.equal((await no.json()).error.code, -32601);
  for (const h of [{ 'mcp-method': 'tools/list' }, { 'mcp-name': 'read_project' }, { 'mcp-protocol-version': '2025-11-25' }]) { const r = await modern('tools/call', { name: 'update_project', arguments: {} }, h); assert.equal(r.status, 400); assert.equal((await r.json()).error.code, -32020); }
  const v = await send(rpc('tools/list', { _meta: { ...META, 'io.modelcontextprotocol/protocolVersion': '2031-01-01' } }), { headers: { 'mcp-protocol-version': '2031-01-01' } }), e = (await v.json()).error; assert.equal(v.status, 400); assert.equal(e.code, -32022); assert.ok(e.data.supported.includes('2026-07-28'));
});
test('reading gives the same figures as the site', async () => {
  const p = (await call('read_project')).data, site = createRequire(import.meta.url)('../site/js/model.js').build(JSON.parse(await readFile(new URL('../site/demo/project.json', import.meta.url), 'utf8')), '2026-01-15');
  assert.equal(p.progress, Math.round(site.percent) + ' %'); assert.equal(p.missions.length, 5); assert.ok(p.underWay.some(i => i.target === 'features/RES-1/tasks/annuler')); assert.ok(p.lastEvents.length); assert.ok(p.lastEvents[0].at >= p.lastEvents.at(-1).at);
});
test('listing and reading items', async () => {
  for (const [kind, n] of [['missions', 5], ['features', 10], ['tasks', 5], ['decisions', 5], ['conditions', 3], ['tests', 4], ['risks', 3], ['lots', 4], ['rules', 2], ['glossary', 7]]) { const l = (await call('list_items', { kind })).data; assert.equal(l.length, n, kind); if (n) { const r = (await call('read_items', { targets: l.map(i => i.target) })).data; assert.ok(r.every(x => x.data && x.version > 0), kind); assert.equal(r[0].data.title, l[0].title); } }
  assert.ok((await call('list_items', { kind: 'features', open_only: true })).data.every(i => i.status !== 'terminee')); assert.ok((await call('list_items', { kind: 'history' })).data[0].at); assert.equal((await call('list_items', { kind: 'members' })).error, true);
  assert.deepEqual((await call('read_items', { targets: ['features/NOPE', 'features/RES-1/tasks/constructor'] })).data.map(x => x.missing), [true, true]);
  for (const bad of ['history/x', 'originals/roadmap', 'features/a"),(id', 'features/RES-1/proofs/0', '../members', 5, null]) assert.equal((await call('read_items', { targets: [bad] })).error, true, String(bad)); assert.equal((await call('read_items', {})).error, true);
});
test('the week is the one of the site', async () => {
  const build = createRequire(import.meta.url)('../site/js/model.js').build, sample = JSON.parse(await readFile(new URL('../site/demo/project.json', import.meta.url), 'utf8'));
  for (const day of ['2026-01-15', '2026-01-24', '2026-01-31', '2026-03-01']) {
    const at = handler({ url: URL_, key: 'sb_publishable_test', fetch: base.fetch, log() {}, now: () => new Date(day + 'T10:00:00Z') }), r = await at(new Request('http://edge/pilot', { method: 'POST', headers: { authorization: 'Bearer ' + good, 'content-type': 'application/json' }, body: JSON.stringify(rpc('tools/call', { name: 'read_week', arguments: {} })) }));
    const W = JSON.parse((await r.json()).result.content[0].text), S = build(sample, day).week, key = L => L.map(x => `${x.day} ${x.type} ${x.title}`.replace(/ G\d : /, ' ')).sort(); assert.deepEqual([W.today, W.to], [S.from, S.to]); assert.deepEqual(key(W.late), key(S.late), day); assert.deepEqual(key(W.due), key(S.due), day); assert.deepEqual(W.underWay.map(x => x.title), S.doing.map(x => x.title));
    assert.ok(W.blocked.length && W.blocked.every(x => x.blocked)); assert.ok(W.events.every(e => e.at.slice(0, 10) >= W.from)); if (day === '2026-01-15') { assert.ok(W.events.length); assert.ok(W.events[0].at <= W.events.at(-1).at); assert.ok(W.late.length && W.due.length); }
  }
});
test('a whole update: read, try, write, and refuse to write it twice', async () => {
  const read = async () => (await call('read_items', { targets: ['features/RES-2'] })).data[0], was = await read();
  const args = { operations: [{ do: 'change', target: 'features/RES-2', version: was.version, set: { status: 'terminee', finishedAt: DAY }, proofs: [{ type: 'pr', ref: '12' }] }], event: { kind: 'terminee', text: 'Essai livré', mission: 'm03', item: 'RES-2' } };
  const t = await call('try_update', args); assert.equal(t.data.written, false); assert.deepEqual(await read(), was);
  assert.equal((await call('update_project', args)).data.written, true); assert.equal((await read()).data.status, 'terminee'); assert.equal((await call('read_project')).data.lastEvents[0].text, 'Essai livré');
  const again = await call('update_project', args); assert.equal(again.error, true); assert.match(again.text, /changed since it was read.*Current version/);
  assert.equal((await call('update_project', {})).error, true); assert.match((await call('update_project', { operations: [{ do: 'change', target: 'history/x', version: 1, set: {} }] })).text, /cannot be written/);
});
test('when the database does not answer, the assistant is told to read again', async () => {
  base.down = 'pilot_write'; const args = { operations: [], event: { kind: 'validee', text: 'x' } }; assert.match((await call('update_project', args)).text, /may have been written/); assert.doesNotMatch((await call('try_update', args)).text, /may have been written/);
  base.down = true; assert.equal((await send(rpc('tools/list'))).status, 503); base.down = false;
});
test('the help names every field that the database accepts, and no other', async () => {
  const help = TOOLS.find(t => t.name === 'update_project').description, line = start => help.split('\n').find(l => l.startsWith('- ' + start));
  for (const [kind, start] of [['task', 'features/ID'], ['mission', 'missions/ID'], ['decision', 'registers/decisions'], ['condition', 'registers/gates'], ['test', 'registers/tests'], ['risk', 'registers/risks'], ['lot', 'registers/lots'], ['rule', 'registers/rules'], ['term', 'registers/glossary'], ['state', 'meta/state']]) {
    const fields = (await base.db.query('select private.pilot_fields($1) f', [kind])).rows[0].f, l = line(start);
    for (const [f, rule] of Object.entries(fields)) { assert.match(l, new RegExp(`\\b${f}\\b`), kind + ' ' + f); if (Array.isArray(rule)) for (const v of rule) assert.match(l, new RegExp(`\\b${v}\\b`), f + ' ' + v); }
    for (const w of l.replace(/^.*?: /, '').match(/\b[a-z]+[A-Z]\w+/g) || []) assert.ok(w in fields || w === 'sheetGap', kind + ': ' + w);
  }
});
test('the log holds no token, no address and nothing of the project', () => { const all = logs.join('\n'); assert.ok(logs.length > 50); assert.ok(!all.includes(good.split('.')[1])); assert.doesNotMatch(all, /@|RES-|Essai/); });

test('the list of the day is written, then read with its titles', async () => {
  const was = JSON.stringify((await base.db.query('select * from public.documents order by collection, id')).rows);
  const w = await call('plan_day', { day: DAY, items: [{ target: 'features/RES-3', note: 'Livrer' }] }); assert.equal(w.error, false, w.text); assert.deepEqual(w.data, { day: DAY, items: 1, left: [] });
  const [d] = (await call('read_days')).data; assert.equal(d.day, DAY); assert.equal(d.items[0].target, 'features/RES-3'); assert.ok(d.items[0].title && d.items[0].status); assert.equal(d.items[0].note, 'Livrer');
  for (const [args, re] of [[{ day: 'demain', items: [] }, /must be a day/], [{ day: DAY }, /list of 5/], [{ day: DAY, items: [{ target: 'features/NOPE' }] }, /does not exist/], [{ day: '2020-01-01', items: [] }, /today or tomorrow/]]) { const r = await call('plan_day', args); assert.equal(r.error, true); assert.match(r.text, re); }
  assert.equal(JSON.stringify((await base.db.query('select * from public.documents order by collection, id')).rows), was); await base.db.exec('delete from public.days');
});
