// Welcome message: the page calls this once after a first sign-in, with the token of the person.
// The database verifies the token, decides if a message is due, and gives the address. Nothing in the request chooses it.
import { message } from './message.js';
const WAIT = 8000;

export function handler({ url, key, site, send, problem = '', fetch = globalThis.fetch, log = console.log }) {
  const origin = new URL(site).origin;
  const reply = (status, body) => new Response(body ? JSON.stringify(body) : null, { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'origin',
    'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info' } });
  async function answer(request, note) {
    if (request.headers.get('origin') !== origin) return reply(403, { error: 'origin_not_allowed' });
    if (request.method === 'OPTIONS') return reply(204);
    if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' });
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(request.headers.get('authorization') || '')?.[1];
    if (!token) return reply(401, { error: 'sign_in_required' });
    if (problem) { note.step = 'settings'; note.code = problem; return reply(503, { error: 'mail_not_configured' }); } // nothing is booked: the message leaves once the settings are there
    const ask = async name => {
      const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', body: '{}', headers: { apikey: key, authorization: 'Bearer ' + token, 'content-type': 'application/json' }, signal: AbortSignal.timeout(WAIT) });
      if (!r.ok) throw Object.assign(new Error(name), { status: r.status }); return r.status === 204 ? null : r.json().catch(() => null);
    };
    note.step = 'claim'; let due;
    try { due = await ask('welcome_claim'); } catch (e) { return reply([401, 403].includes(e.status) ? e.status : 503, { error: 'not_available' }); }
    if (!due) return reply(200, { sent: false });
    note.step = 'send';
    try { await send({ to: { name: '', address: due.to },  ...message({ site, sample: due.sample }) }); } catch (e) { note.code = String(e?.code || e?.name || 'error').slice(0, 30); note.smtp = /^\d{3}[ -]\d\.\d+\.\d+/.exec(e?.response || '')?.[0]; return reply(502, { error: note.code === 'EAUTH' ? 'mail_login_refused' : 'mail_refused' }); }
    note.step = 'sent';
    try { await ask('welcome_sent'); } catch { note.step = 'sent, not recorded'; }
    return reply(200, { sent: true });
  }
  return async request => { const note = {}, r = await answer(request, note); log(JSON.stringify({ status: r.status, ...note })); return r; }; // no address, no token
}
