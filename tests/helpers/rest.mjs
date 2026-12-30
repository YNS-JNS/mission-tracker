// Plays the part of Supabase that the pilot server talks to: it checks the token, then runs the request on the real database.
import { database } from './database.mjs';
import { fromProject } from '../../scripts/backup.mjs';
import { readFile } from 'node:fs/promises';
export const URL_ = 'https://abcdefghijklmnopqrst.supabase.co', TOOL = '11111111-2222-4333-8444-555555555555';
const uuid = n => `00000000-0000-4000-8000-00000000000${n}`, PEOPLE = { owner: 1, reader: 2, stranger: 3 }, b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
/** A token as Supabase makes them, signed "good" here. */
export const token = (who, client_id, signature = 'good') => `${b64({ alg: 'ES256' })}.${b64({ sub: uuid(PEOPLE[who]), role: 'authenticated', ...(client_id && { client_id }) })}.${signature}`;
export async function rest() {
  const db = await database(), sample = JSON.parse(await readFile(new URL('../../site/demo/project.json', import.meta.url), 'utf8')), calls = [];
  await db.exec("insert into private.members (email, role) values ('owner@example.com', 'owner'), ('reader@example.com', 'reader')");
  for (const [who, n] of Object.entries(PEOPLE)) await db.query('insert into auth.identities values ($1, $2, $3, now())', [uuid(n), 'github', { email: who + '@example.com', email_verified: true }]);
  await db.query('select private.restore($1)', [fromProject(sample)]); await db.query('insert into private.pilots values ($1)', [TOOL]);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  /** Only the filters that the server uses. */
  const where = q => {
    if (q.has('or')) return q.get('or').slice(1, -1).split(/,(?=and\(|collection)(?![^(]*\))/).map(c => { let m;
      if ((m = /^collection\.in\.\(([\w,]+)\)$/.exec(c))) return `collection in (${m[1].split(',').map(x => `'${x}'`)})`;
      if ((m = /^and\(collection\.eq\.(\w+),id\.eq\."?([\w.-]+?)"?\)$/.exec(c))) return `(collection = '${m[1]}' and id = '${m[2]}')`; throw new Error('filter: ' + c); }).join(' or ');
    return ['collection', 'id'].filter(k => q.has(k)).map(k => { const m = /^eq\.([\w.-]+)$/.exec(q.get(k)); return `${k} = '${m[1]}'`; }).join(' and ');
  };
  const api = { db, calls, down: false, async fetch(address, { method = 'GET', headers, body } = {}) {
    const u = new URL(address), [, payload, signature] = headers.authorization.replace('Bearer ', '').split('.'); calls.push(`${method} ${u.pathname}`);
    if (api.down === true || (api.down && u.pathname.endsWith(api.down))) throw new DOMException('timeout', 'TimeoutError');
    if (signature !== 'good' || !headers.apikey) return json({ message: 'JWT invalid' }, 401);
    const run = (sql, args) => db.transaction(async t => { await t.query("select set_config('request.jwt.claims', $1, true)", [Buffer.from(payload, 'base64url').toString()]); await t.exec('set local role authenticated'); return (await t.query(sql, args)).rows; });
    try {
      const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(u.pathname)?.[1], a = body && JSON.parse(body);
      if (rpc === 'pilot_me') return json((await run('select public.pilot_me() r'))[0].r);
      if (rpc === 'pilot_write') return json((await run('select public.pilot_write($1, $2, $3) r', [JSON.stringify(a.operations ?? null), a.event && JSON.stringify(a.event), a.dry]))[0].r);
      if (rpc === 'pilot_day') return json((await run('select public.pilot_day($1, $2) r', [a.day, JSON.stringify(a.items)]))[0].r);
      if (u.pathname === '/rest/v1/days') return json(await run('select day::text, items, updated_at from public.days order by day desc limit 8'));
      const q = u.searchParams, order = q.has('order') ? "order by data ->> 'at' desc" : 'order by collection, id';
      return json(await run(`select ${q.get('select')} from public.documents where ${where(q)} ${order} limit ${+(q.get('limit') || 1000)}`));
    } catch (e) { return json({ code: e.code, message: e.message, hint: e.hint }, /^PT(\d+)$/.exec(e.code)?.[1] | 0 || (e.code === '42501' ? 403 : 400)); }
  } };
  return api;
}
