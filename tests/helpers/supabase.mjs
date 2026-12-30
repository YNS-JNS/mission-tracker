// Plays Supabase in the browser tests: the page talks to a real database, with the real rights, but nothing leaves the computer.
import { readFile } from 'node:fs/promises';
import { database } from './database.mjs';
import { fromProject } from '../../scripts/backup.mjs';
import { SOURCES, sources } from '../../scripts/configure.mjs';
export const URL_ = 'https://abcdefghijklmnopqrst.supabase.co';
const uuid = n => `00000000-0000-4000-8000-00000000000${n}`, b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
export const PEOPLE = { owner: 1, reader: 2, stranger: 3 };
const session = who => { const exp = Math.floor(Date.now() / 1000) + 3600, email = who + '@example.com', user = { id: uuid(PEOPLE[who]), aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', email, exp })}.test`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'test', user }; };

export async function supabase() {
  const db = await database(), sample = JSON.parse(await readFile(new URL('../../site/demo/project.json', import.meta.url), 'utf8'));
  await db.exec("insert into private.members (email, role) values ('owner@example.com', 'owner'), ('reader@example.com', 'reader')");
  for (const [who, n] of Object.entries(PEOPLE)) await db.query('insert into auth.identities values ($1, $2, $3, now())', [uuid(n), 'github', { email: who + '@example.com', email_verified: true }]);
  await db.query('select private.restore($1)', [fromProject(sample)]);
  const as = (claims, sql, args) => db.transaction(async t => { await t.exec(`set local role ${claims ? 'authenticated' : 'anon'}`); if (claims) await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]); return (await t.query(sql, args)).rows; });
  /** Prepares a page. `who` is signed in already; `next` signs in when the page asks; `refuse` is the reason given instead; `demand` is what an application asks. */
  const prepare = ({ who, next, refuse, demand, mail } = {}) => async page => {
    const calls = []; page.calls = calls; let push = null; page.change = () => push && push();
    await page.route('**/js/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.CONFIG = { url: '${URL_}', key: 'sb_publishable_test', providers: ['github', 'google'] };` }));
    await page.route(u => ['/', '/autoriser.html'].includes(u.pathname), async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(SOURCES, () => sources(URL_)) }); });
    if (who) await page.addInitScript(s => { if (!sessionStorage.getItem('once')) { localStorage.setItem('mt2-session', s); sessionStorage.setItem('once', '1'); } }, JSON.stringify(session(who)));
    await page.routeWebSocket(u => u.href.startsWith(URL_.replace('https', 'wss')), ws => ws.onMessage(m => {
      const [join, ref, topic, event, ask] = JSON.parse(m), send = (e, payload, r = null) => ws.send(JSON.stringify([join, r, topic, e, payload]));
      if (event === 'phx_join') { page.live = ask.config.postgres_changes.map(x => x.table); send('phx_reply', { status: 'ok', response: { postgres_changes: ask.config.postgres_changes.map((x, i) => ({ id: 7 + i, ...x })) } }, ref); push = () => send('postgres_changes', { ids: [7], data: { type: 'UPDATE', schema: 'public', table: 'documents', commit_timestamp: '2026-01-01T00:00:00Z', columns: [], record: {}, old_record: {}, errors: null } }); }
      else send('phx_reply', { status: 'ok', response: {} }, ref);
    }));
    await page.route(URL_ + '/**', async route => {
      const q = route.request(), u = new URL(q.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (body, status = 200) => route.fulfill({ status, headers: cors, json: body }); calls.push(`${q.method()} ${u.pathname}`);
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (u.pathname === '/auth/v1/authorize') { const back = u.searchParams.get('redirect_to'); const to = back + (back.includes('?') ? '&' : '?') + (refuse ? 'error=server_error&error_description=' + encodeURIComponent(refuse) : 'code=one-time');
        return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(to)})</script>` }); } // a script, because the tests cannot intercept the end of an HTTP redirect
      if (u.pathname === '/auth/v1/token') return json(session(next));
      if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors });
      const ask = /^\/auth\/v1\/oauth\/authorizations\/([\w-]+)(\/consent)?$/.exec(u.pathname); // the demand of an application, as the owner sees it
      if (ask) { if (!demand || ask[1] !== demand.id) return json({ code: 404, error_code: 'oauth_authorization_not_found', msg: 'authorization not found' }, 404); if (!ask[2]) return json(demand.known ? { redirect_url: demand.to + '?code=known' } : { authorization_id: demand.id, redirect_uri: demand.to, client: { id: 'x', name: demand.name }, user: { id: 'x', email: 'x' }, scope: 'email' });
        const { action } = q.postDataJSON(); calls.push(action); return json({ redirect_url: demand.to + (action === 'approve' ? '?code=yes' : '?error=access_denied') }); }
      const token = (q.headers().authorization || '').split('.')[1], claims = token ? JSON.parse(Buffer.from(token, 'base64url')) : null;
      if (u.pathname === '/functions/v1/welcome') { const to = q.postData() ? q.postDataJSON().invite : undefined; let due = true; if (to !== undefined) { due = !mail || mail === 'down' ? (await as(claims, 'select public.invite_claim($1) r', [to]))[0].r : null; if (due) calls.push('invitation ' + due.to); }
        if (mail) return json({ error: mail === 'down' ? 'mail_refused' : mail }, 502); if (to !== undefined && due) await as(claims, 'select public.invite_sent($1)', [to]); return json({ sent: !!due }); }
      try {
        const rpc = /^\/rest\/v1\/rpc\/(access_\w+|item_changes|welcome_\w+)$/.exec(u.pathname);
        if (rpc) { const args = Object.values(q.postDataJSON() || {}), rows = await as(claims, `select public.${rpc[1]}(${args.length ? '$1' : ''}) r`, args); return json(rows[0].r === '' ? null : rows[0].r); }
        if (u.pathname === '/rest/v1/days') return json(await as(claims, 'select day::text, items, updated_at from public.days order by day desc limit 8'));
        const id = u.searchParams.get('id');
        if (id) { const rows = await as(claims, "select data from public.documents where collection = 'originals' and id = $1", [id.slice(3)]); return json(rows); }
        const from = +(u.searchParams.get('offset') || 0), limit = +(u.searchParams.get('limit') || 1000);
        return json(await as(claims, "select collection, id, data from public.documents where collection <> 'originals' order by collection, id limit $1 offset $2", [limit, from]));
      } catch (e) { return json({ code: e.code, message: e.message }, e.code === '42501' ? 403 : 400); }
    });
  };
  return { db, prepare };
}
