// The welcome message: who can ask for it, where it goes, and what it says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../supabase/functions/welcome/server.js';
import { settings } from '../supabase/functions/welcome/settings.js';
import { invitation, message } from '../supabase/functions/welcome/message.js';
const SITE = 'https://site.example/tracker/', ORIGIN = 'https://site.example', TOKEN = 'aaa.bbb.ccc';
function setup({ claim = { to: 'reader@example.com', sample: false }, status = 200, send, recorded = 204, ready = true } = {}) {
  const asked = [], mails = [], logs = [], sentBodies = [];
  const fetch = async (u, { headers, body: sentBody }) => { asked.push([u.split('/').pop(), headers.authorization]); sentBodies.push(sentBody); return u.endsWith('_claim') ? new Response(JSON.stringify(claim), { status }) : new Response(null, { status: recorded }); };
  const serve = handler({ url: 'https://db.example', key: 'public', site: SITE, fetch, log: l => logs.push(l), problem: ready ? '' : 'password', send: send || (async m => { mails.push(m); }) });
  return { asked, mails, logs, sentBodies, call: ({ method = 'POST', origin = ORIGIN, token = TOKEN, body } = {}) => serve(new Request('https://db.example/functions/v1/welcome', { method, body, headers: { ...(origin && { origin }), ...(token && { authorization: 'Bearer ' + token }) } })) };
}
test('the message goes to the address given by the database, whatever the request says', async () => {
  const s = setup(), r = await s.call({ body: JSON.stringify({ to: 'other@example.com' }) }); assert.deepEqual([r.status, await r.json()], [200, { sent: true }]);
  assert.equal(s.mails.length, 1); assert.deepEqual(s.mails[0].to, { name: '', address: 'reader@example.com' }); assert.deepEqual(s.asked, [['welcome_claim', 'Bearer ' + TOKEN], ['welcome_sent', 'Bearer ' + TOKEN]]);
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN); assert.doesNotMatch(s.logs.join(), /@|aaa\.bbb/, 'no address and no token in the log');
});
test('nothing is sent when nothing is due, or to someone who is not authorised', async () => {
  let s = setup({ claim: null }); assert.deepEqual(await (await s.call()).json(), { sent: false }); assert.equal(s.mails.length, 0); assert.equal(s.asked.length, 1);
  for (const status of [401, 403]) { s = setup({ status }); assert.equal((await s.call()).status, status); assert.equal(s.mails.length, 0); } s = setup({ status: 500 }); assert.equal((await s.call()).status, 503); assert.equal(s.mails.length, 0);
});
test('another site, no token, another method: refused before the database', async () => {
  const s = setup(); for (const origin of ['https://evil.example', 'null', '']) assert.equal((await s.call({ origin })).status, 403); assert.equal((await s.call({ token: '' })).status, 401); assert.equal((await s.call({ token: 'x' })).status, 401); assert.equal((await s.call({ method: 'GET' })).status, 405);
  assert.equal((await s.call({ method: 'OPTIONS', token: '' })).status, 204); assert.equal(s.asked.length, 0);
});
test('without the mail settings, no try is used up', async () => { const s = setup({ ready: false }); assert.equal((await s.call()).status, 503); assert.equal(s.asked.length, 0); assert.match(s.logs[0], /"password"/); });
test('a refused mail is not recorded as sent, and its reason stays short in the log', async () => {
  const s = setup({ send: async () => { throw Object.assign(new Error('535 reader@example.com bad password'), { code: 'EAUTH', response: '535-5.7.8 Username and password not accepted for reader@example.com' }); } }), r = await s.call(); assert.equal(r.status, 502); assert.deepEqual(await r.json(), { error: 'mail_login_refused' }); assert.match(s.logs[0], /535-5\.7\.8/); assert.equal(s.asked.length, 1); assert.match(s.logs[0], /EAUTH/); assert.doesNotMatch(s.logs[0], /@|password/);
});
test('an application password works as Google shows it, and a wrong setting is named without its value', () => {
  const user = 'team@example.com', ok = 'abcdefghijklmnop';
  for (const password of [ok, 'abcd efgh ijkl mnop', ' abcd\u00a0efgh\u00a0ijkl\u00a0mnop\n', `"${ok}"`]) assert.deepEqual(settings({ user: ' ' + user + '\n', password }), { host: 'smtp.gmail.com', user, pass: ok, problem: '' });
  for (const [s, problem] of [[{}, 'missing'], [{ user }, 'missing'], [{ user: 'team', password: ok }, 'address'], [{ user: ok, password: user }, 'address'], [{ user, password: 'My usual password 1' }, 'password']]) assert.equal(settings(s).problem, problem);
  assert.deepEqual(settings({ user, password: ' two words ', host: 'mail.example.com' }), { host: 'mail.example.com', user, pass: 'two words', problem: '' }, 'another provider: the password is kept as it is');
});
test('the message says the same thing in HTML and in plain text', () => {
  const m = message({ site: SITE }), plain = m.html.replace(/<[^>]+>/g, ' '); assert.equal(m.subject, 'Bienvenue dans Mission Tracker'); assert.match(message({ site: SITE, sample: true }).subject, /^Essai/);
  for (const part of ['Votre accès est ouvert', 'consultation', 'Ouvrez le tableau de bord', 'Cette semaine', 'Roadmap', 'Epic', '30 jours', 'une seule fois']) { assert.ok(m.text.includes(part), part); assert.ok(plain.includes(part), part); }
  assert.ok(m.text.includes(SITE)); assert.doesNotMatch(m.html, /<img|<script|<link|@import|url\(/i, 'nothing to load, nothing that follows the reader'); for (const [, to] of m.html.matchAll(/href="([^"]*)"/g)) assert.ok(to.startsWith(SITE), to);
  assert.ok(Buffer.byteLength(m.html) < 100000, 'Gmail cuts longer messages');
});
test('an invitation goes to the address the database gives back, with the steps to sign in', async () => {
  const s = setup({ claim: { to: 'new@example.com' } }), r = await s.call({ body: JSON.stringify({ invite: ' New@example.com' }) }); assert.deepEqual([r.status, await r.json()], [200, { sent: true }]);
  assert.deepEqual(s.asked.map(a => a[0]), ['invite_claim', 'invite_sent']); assert.deepEqual(s.sentBodies.map(b => JSON.parse(b)), [{ address: ' New@example.com' }, { address: ' New@example.com' }]); assert.equal(s.mails[0].to.address, 'new@example.com'); assert.equal(s.mails[0].subject, 'Votre invitation à Mission Tracker'); assert.doesNotMatch(s.logs.join(), /@/);
  for (const body of ['{', 'null', '{"invite":5}', JSON.stringify({ invite: 'a'.repeat(300) })]) { const t = setup(); assert.equal((await t.call({ body })).status, 400, body); assert.equal(t.asked.length, 0); }
  const no = setup({ status: 403 }); assert.equal((await no.call({ body: '{"invite":"x@example.com"}' })).status, 403); assert.equal(no.mails.length, 0); const out = setup({ claim: null }); assert.deepEqual(await (await out.call({ body: '{"invite":"x@example.com"}' })).json(), { sent: false }); assert.equal(out.mails.length, 0);
});
test('the invitation says how to get in, in HTML and in plain text', () => {
  const m = invitation({ site: SITE, to: 'new@example.com', host: 'db.example' }), plain = m.html.replace(/<[^>]+>/g, ' '); for (const part of ['new@example.com', 'Google ou GitHub', 'db.example', 'aucun mot de passe', 'n’est pas autorisée', 'ignorez-la']) { assert.ok(m.text.includes(part), part); assert.ok(plain.includes(part), part); }
  assert.ok(m.text.includes(SITE)); assert.doesNotMatch(m.html, /<img|<script|<link|@import|url\(/i); for (const [, to] of m.html.matchAll(/href="([^"]*)"/g)) assert.ok(to.startsWith(SITE), to); assert.ok(invitation({ site: SITE, to: '"<b>"@example.com', host: 'x' }).html.includes('&lt;b&gt;'));
});
