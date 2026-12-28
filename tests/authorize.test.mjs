// The page where the owner accepts or refuses an application.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
import { supabase, URL_ } from './helpers/supabase.mjs';
let site, browser, online; const ID = 'demande-0123456789', BACK = 'https://claude.ai/api/mcp/auth_callback', demand = { id: ID, name: 'Claude', to: BACK };
before(async () => { [site, browser, online] = await Promise.all([serve(), chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }), supabase()]); });
after(async () => { await browser?.close(); site?.close(); await online?.db.close(); });
async function open(who, { query = '?authorization_id=' + ID, size = { width: 1280, height: 900 }, ...opt } = {}) {
  const context = await browser.newContext({ viewport: size }), page = await context.newPage(), problems = [], left = [];
  page.on('pageerror', e => problems.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) problems.push(m.text()); });
  await online.prepare({ who, demand, ...opt })(page); await page.route(u => !u.href.startsWith(site.url) && !u.href.startsWith(URL_) && /^http/.test(u.protocol), r => { left.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<h1>Ailleurs</h1>' }); });
  await page.goto(site.url + 'autoriser.html' + query); await page.waitForSelector('#ask section:not([hidden]):not(#wait), h1:has-text("Ailleurs")');
  return { page, problems, left, text: () => page.innerText('body'), answers: () => page.calls.filter(c => c === 'approve' || c === 'deny'), close: () => context.close() };
}
test('the owner sees who asks, for what, and accepts', async () => {
  const s = await open('owner'), t = await s.text(); for (const re of [/Laisser Claude mettre à jour/, /owner@example\.com/, /claude\.ai/, /ne pourra pas/i, /Supprimer/]) assert.match(t, re); assert.deepEqual(s.answers(), []);
  await s.page.click('text=Autoriser >> nth=-1'); await s.page.waitForSelector('text=Ailleurs'); assert.deepEqual(s.left, [BACK + '?code=yes']); assert.deepEqual(s.answers(), ['approve']); assert.deepEqual(s.problems, []); await s.close();
});
test('the owner refuses', async () => { const s = await open('owner'); await s.page.click('#no'); await s.page.waitForSelector('text=Ailleurs'); assert.deepEqual(s.left, [BACK + '?error=access_denied']); assert.deepEqual(s.answers(), ['deny']); await s.close(); });
test('nobody else is asked, and the demand is not even read', async () => {
  for (const who of ['reader', 'stranger']) { const s = await open(who); assert.match(await s.text(), /Réservé au propriétaire/); assert.ok(!(await s.page.isVisible('#yes'))); assert.ok(!s.page.calls.some(c => c.includes('/oauth/'))); await s.page.click('#other'); await s.page.waitForSelector('text=Continuer avec GitHub'); await s.close(); }
});
test('signing in comes back to the same demand', async () => { const s = await open(null, { next: 'owner' }); assert.match(await s.text(), /Connectez-vous/); await s.page.click('text=Continuer avec GitHub'); await s.page.waitForSelector('#consent:not([hidden])'); assert.equal(new URL(s.page.url()).search, '?authorization_id=' + ID); assert.deepEqual(s.problems, []); await s.close(); });
test('an account that is not authorised is told so', async () => { const s = await open(null, { refuse: 'address not authorised' }); await s.page.click('text=Continuer avec GitHub'); await s.page.waitForSelector('text=Ce compte n’est pas autorisé'); await s.close(); });
test('an application that would answer elsewhere is refused, whatever its name', async () => {
  for (const to of ['https://evil.example/callback', 'http://claude.ai/callback', 'https://claude.ai.evil.example/x', 'javascript:alert(1)']) { const s = await open('owner', { demand: { ...demand, to } }); assert.match(await s.text(), /Application inconnue/); assert.deepEqual(s.answers(), ['deny']); assert.deepEqual(s.left, []); await s.close(); }
  const s = await open('owner', { demand: { ...demand, known: true, to: 'https://evil.example/callback' } }); assert.match(await s.text(), /n’a pas abouti/); assert.deepEqual(s.left, []); await s.close();
});
test('an application accepted before goes straight back', async () => { const s = await open('owner', { demand: { ...demand, known: true } }); await s.page.waitForSelector('text=Ailleurs'); assert.deepEqual(s.left, [BACK + '?code=known']); await s.close(); });
test('a name is shown as text, never as a page', async () => { const s = await open('owner', { demand: { ...demand, name: '<img src=x onerror=alert(1)>' } }); assert.match(await s.text(), /<img src=x/); assert.equal(await s.page.locator('#ask img').count(), 0); await s.close(); });
test('an old, missing or made-up demand', async () => {
  let s = await open('owner', { demand: null }); assert.match(await s.text(), /n’est plus valable/); await s.close();
  for (const query of ['', '?authorization_id=', '?authorization_id=../../user', '?authorization_id=<b>']) { s = await open('owner', { query }); assert.match(await s.text(), /Aucune demande en cours/); assert.ok(!s.page.calls.length); await s.close(); }
});
test('the page refuses to be shown inside another one', async () => {
  const s = await open('owner'); await s.page.route('**/frame', r => r.fulfill({ contentType: 'text/html', body: `<iframe src="${site.url}autoriser.html?authorization_id=${ID}"></iframe>` })); await s.page.goto(site.url + 'frame');
  const f = s.page.frameLocator('iframe'); await f.locator('text=Page refusée ici').waitFor(); assert.equal(await f.locator('#yes').isVisible(), false); await s.close();
});
test('it fits on a phone', async () => { const s = await open('owner', { size: { width: 390, height: 844 } }); assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (process.env.SHOT) await s.page.screenshot({ path: process.env.SHOT + '/phone.png' }); await s.close(); const d = await open('owner'); if (process.env.SHOT) await d.page.screenshot({ path: process.env.SHOT + '/desk.png' }); await d.close(); });
