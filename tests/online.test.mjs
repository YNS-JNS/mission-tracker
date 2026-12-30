// The site connected to its database: sign-in, reading, live changes, access list, removal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
import { check } from '../scripts/configure.mjs';
import { supabase, URL_ } from './helpers/supabase.mjs';
let site, browser, online;
before(async () => { [site, browser, online] = await Promise.all([serve(), chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }), supabase()]); });
after(async () => { await browser?.close(); site?.close(); await online?.db.close(); });
async function open(who, hash = '', opt = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...opt.context }), page = await context.newPage(), problems = [], outside = [];
  page.on('pageerror', e => problems.push(String(e))); page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!u.startsWith(site.url) && !u.startsWith(URL_) && !/^(data|blob):/.test(u)) outside.push(u); });
  await online.prepare({ who, ...opt })(page); await page.goto(site.url + (hash && '#' + hash)); await page.waitForSelector('h1, .mt-state');
  return { page, problems, outside, text: () => page.innerText('body'), close: () => context.close() };
}
const SECRET = /bibliothèque|RES-1/i;

test('a visitor sees the sign-in choices and nothing of the project', async () => {
  const s = await open(null); assert.match(await s.text(), /Connectez-vous/); assert.doesNotMatch(await s.text(), SECRET);
  assert.equal(await s.page.locator('[data-act=signin]').count(), 2); assert.ok(!s.page.calls.some(c => c.includes('/rest/')), 'no data is asked for'); assert.deepEqual(s.problems, []); await s.close();
});
test('signing in comes back to the page that was asked, with a clean address', async () => {
  const s = await open(null, 'gantt', { next: 'reader' }); await s.page.click('text=Continuer avec GitHub'); await s.page.waitForSelector('#gs');
  await s.page.waitForFunction(() => location.hash === '#gantt' && !location.search); assert.match(await s.text(), /reader@example\.com/); assert.match(await s.text(), SECRET);
  assert.equal(await s.page.locator('a[href="#acces"]').count(), 0); assert.deepEqual(s.problems, []); assert.deepEqual(s.outside, []); await s.close();
});
test('an address that is not authorised is told so, and sees nothing', async () => {
  let s = await open('stranger'); assert.match(await s.text(), /n’est pas autorisée/); assert.match(await s.text(), /stranger@example\.com/); assert.doesNotMatch(await s.text(), SECRET);
  await s.page.click('text=Changer de compte'); await s.page.waitForSelector('[data-act=signin]'); await s.close();
  s = await open(null, '', { refuse: 'address not authorised' }); await s.page.click('text=Continuer avec Google'); await s.page.waitForSelector('text=n’est pas autorisée'); assert.equal(new URL(s.page.url()).search, ''); await s.close();
});
test('a change in the database shows without reloading', async () => {
  const s = await open('reader', 'f-RES-1', { context: { reducedMotion: 'no-preference' } }); await s.page.waitForSelector('h1'); await s.page.waitForTimeout(700);
  await online.db.exec("update public.documents set data = jsonb_set(data, '{title}', '\"Titre changé en direct\"') where collection = 'features' and id = 'RES-1'"); s.page.change();
  await s.page.waitForSelector('h1:has-text("Titre changé en direct")'); assert.equal(await s.page.evaluate(() => document.getAnimations().length), 0, 'the page does not move'); await s.close();
});
test('an original row is read from the database', async () => { const s = await open('reader', 'd-DEC-2'); await s.page.locator('details.orig summary').first().click(); await s.page.waitForFunction(() => /Deux modèles/.test(document.querySelector('.orig-body').innerText)); await s.close(); });
test('the journal of an item is read from the database, and shows no person', async () => {
  await online.db.exec("update public.documents set data = data || '{\"notes\": \"Vue en direct\"}' where collection = 'features' and id = 'RES-3'");
  const s = await open('reader', 'f-RES-3'); assert.ok(!s.page.calls.some(c => c.includes('item_changes')), 'only when asked'); await s.page.click('details[data-changes] summary'); await s.page.waitForSelector('.chg:has-text("Vue en direct")'); assert.doesNotMatch(await s.page.locator('details[data-changes]').innerText(), /@|postgres|pilot/); assert.deepEqual(s.problems, []); await s.close();
});
test('the owner adds and removes an access, and the removed person loses the page', async () => {
  const s = await open('owner', 'acces'); await s.page.waitForSelector('td:has-text("Propriétaire")'); const has = a => s.page.locator('tr', { hasText: a }).count();
  await s.page.fill('#address', 'Stranger@example.com'); await s.page.click('#invite button'); await s.page.waitForSelector('tr:has-text("stranger@example.com")'); assert.equal(await s.page.inputValue('#address'), '');
  const t = await open('stranger'); assert.match(await t.page.innerText('h1'), /./);
  const row = s.page.locator('tr', { hasText: 'stranger@example.com' }); await row.getByRole('button', { name: 'Retirer' }).click(); assert.equal(await has('stranger@example.com'), 1, 'asks first'); await row.getByRole('button', { name: 'Confirmer' }).click(); await s.page.waitForFunction(() => !document.querySelector('#main').innerText.includes('stranger@example.com'));
  assert.deepEqual(s.problems, []); await s.close();
  await t.page.evaluate(() => dispatchEvent(new Event('online'))); await t.page.waitForSelector('text=n’est pas autorisée'); assert.doesNotMatch(await t.text(), SECRET); await t.close();
});
test('a reader who types the address of the access page gets the dashboard', async () => { const s = await open('reader', 'acces'); assert.equal(await s.page.locator('#invite').count(), 0); assert.ok(!s.page.calls.some(c => c.includes('access_list'))); await s.close(); });
test('the access page fits on a phone', async () => { const s = await open('owner', 'acces', { context: { viewport: { width: 390, height: 844 } } }); await s.page.waitForSelector('td'); assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await s.close(); });
test('signing out drops the session', async () => { const s = await open('reader'); await s.page.click('text=Se déconnecter'); await s.page.waitForSelector('[data-act=signin]'); assert.equal(await s.page.evaluate(() => localStorage.getItem('mt2-session')), null); await s.close(); });
test('the site refuses to be configured with a secret key', () => {
  assert.throws(() => check(URL_, 'sb_secret_' + 'x'.repeat(12), ['github']), /publishable/); assert.throws(() => check(URL_, 'any.other.key', ['github']), /publishable/); assert.throws(() => check('http://abcdefghijklmnopqrst.supabase.co', 'sb_publishable_abcdefghijkl', ['github'])); check(URL_, 'sb_publishable_abcdefghijkl', ['github', 'google']);
});

test('an added address gets its invitation at once, and the owner can send it again', async () => {
  await online.db.exec("delete from private.members where email like 'new%'"); const add = async (s, a) => { await s.page.waitForSelector('#address'); await s.page.fill('#address', a); await s.page.click('#invite button'); }, sent = s => s.page.calls.filter(c => c.startsWith('invitation '));
  let s = await open('owner', 'acces'); await add(s, 'New@Example.com'); await s.page.waitForSelector('#toast:has-text("Adresse autorisée. Invitation envoyée.")'); assert.deepEqual(sent(s), ['invitation new@example.com']); const row = s.page.locator('tr', { hasText: 'new@example.com' }); assert.match(await row.innerText(), /Invitation envoyée le/);
  await row.getByRole('button', { name: 'Renvoyer l’invitation' }).click(); await s.page.waitForSelector('#toast:has-text("Attendez une minute")'); assert.equal(sent(s).length, 1, 'not twice in a minute');
  await online.db.exec("update private.invitations set asked_at = now() - interval '2 minutes'"); await row.getByRole('button', { name: 'Renvoyer l’invitation' }).click(); await s.page.waitForSelector('#toast:has-text("Invitation envoyée.")'); assert.equal(sent(s).length, 2);
  await add(s, 'not-valid@x'); await s.page.waitForSelector('.note:has-text("n’est pas valide")'); assert.equal(sent(s).length, 2, 'nothing leaves for a refused address'); assert.equal(await s.page.inputValue('#address'), 'not-valid@x'); await s.close();
  s = await open('owner', 'acces', { mail: 'down' }); await add(s, 'new2@example.com'); await s.page.waitForSelector('#toast:has-text("Adresse autorisée. L’invitation n’est pas partie.")'); assert.match(await s.page.locator('tr', { hasText: 'new2@example.com' }).innerText(), /Invitation non envoyée[^]*Envoyer l’invitation/); await s.close();
  await online.db.exec("delete from private.members where email like 'new%'");
});
test('a new reader is welcomed once, the owner is not', async () => {
  await online.db.exec('delete from private.welcomes'); const count = s => s.page.calls.filter(c => c === 'POST /functions/v1/welcome').length;
  let s = await open('reader'); await s.page.waitForFunction(() => document.querySelector('h1')); await s.page.waitForTimeout(200); assert.equal(count(s), 1); await s.page.evaluate(() => dispatchEvent(new Event('online'))); await s.page.waitForTimeout(900); assert.equal(count(s), 1); assert.deepEqual(s.problems, []); await s.close();
  await online.db.exec("insert into private.welcomes (email, tries, asked_at, sent_at) values ('reader@example.com', 1, now(), now())"); s = await open('reader'); await s.page.waitForTimeout(200); assert.equal(count(s), 0); await s.close();
  s = await open('owner', 'acces'); await s.page.waitForSelector('td:has-text("Guide envoyé le")'); assert.equal(count(s), 0); await s.page.click('[data-act=welcome-sample]'); await s.page.waitForSelector('#toast:has-text("envoyé à votre adresse")'); assert.equal(count(s), 1); await s.close();
});
test('a welcome that fails never disturbs the page, and the owner sees it', async () => {
  await online.db.exec("delete from private.welcomes"); let s = await open('reader', '', { mail: 'down' }); await s.page.waitForTimeout(300); assert.match(await s.text(), SECRET); await s.close();
  await online.db.exec("insert into private.welcomes (email, tries, asked_at) values ('reader@example.com', 1, now() - interval '5 minutes')"); s = await open('owner', 'acces', { mail: 'down' }); await s.page.waitForSelector('td:has-text("Guide non envoyé")'); await s.page.click('[data-act=welcome-sample]'); await s.page.waitForSelector('#toast:has-text("Réessayez dans quelques minutes")'); await s.close();
  for (const [mail, words] of [['mail_login_refused', 'Gmail refuse'], ['mail_not_configured', 'MAIL_PASSWORD']]) { s = await open('owner', 'acces', { mail }); await s.page.click('[data-act=welcome-sample]'); await s.page.waitForSelector(`#toast:has-text("${words}")`); await s.close(); }
});
const ago = n => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }; // the day of the page
const days = async (...list) => { await online.db.exec('delete from public.days'); for (const [n, ...targets] of list) await online.db.query('insert into public.days (day, items) values ($1, $2)', [ago(n), JSON.stringify(targets.map(target => ({ target, note: 'Note privée ' + target })))]); };
test('the owner reads the list of the day, with what is carried over, and sees it change', async () => {
  await days([1, 'features/RES-2'], [0, 'features/RES-2', 'features/RES-3']); const s = await open('owner', 'aujourdhui'); await s.page.waitForSelector('h1:has-text("Aujourd’hui")');
  const main = await s.page.innerText('#main'); assert.match(main, /visible par vous seul/); assert.match(main, /0 sur 2/); assert.equal(main.match(/Reporté/g).length, 1); assert.match(main, /Jours précédents/); assert.equal(await s.page.title(), 'Aujourd’hui, Mission Tracker');
  await s.page.waitForTimeout(600); assert.deepEqual(s.page.live, ['documents', 'days']); await days([0, 'features/RES-3']); s.page.change(); await s.page.waitForFunction(() => /0 sur 1/.test(document.querySelector('#main').innerText)); assert.deepEqual(s.problems, []); await s.close();
});
test('the list of the day has two groups: what is under way, and the rest', async () => {
  await days([0, 'features/RES-1', 'features/RES-2']); const s = await open('owner', 'aujourdhui'); await s.page.waitForSelector('.mt-row'); const text = () => s.page.innerText('#main');
  assert.match(await text(), /En cours[^]*RES-1[^]*À terminer aujourd’hui[^]*0 sur 1[^]*RES-2/);
  await days([0, 'features/RES-1']); s.page.change(); await s.page.waitForFunction(() => /Rien d’autre n’est prévu/.test(document.querySelector('#main').innerText));
  await days([0, 'features/RES-2']); s.page.change(); await s.page.waitForFunction(() => /Aucun travail de la liste n’est en cours/.test(document.querySelector('#main').innerText)); assert.deepEqual(s.problems, []); await s.close();
});
test('without a list for today, the page says so and keeps what is not finished', async () => {
  await days([1, 'features/RES-2']); let s = await open('owner', 'aujourdhui'); assert.match(await s.page.innerText('#main'), /pas encore préparée[^]*Reporté/); await s.close(); await days(); s = await open('owner', 'aujourdhui'); assert.match(await s.page.innerText('#main'), /pas encore préparée/); assert.deepEqual(s.problems, []); await s.close();
});
test('a reader never meets the list of the day: no link, no request, no row', async () => {
  await days([0, 'features/RES-2']); const s = await open('reader', 'aujourdhui'); await s.page.waitForTimeout(600); assert.match(await s.page.innerText('h1'), /Où en est le projet/); assert.doesNotMatch(await s.page.content(), /aujourdhui"|Note privée/); assert.doesNotMatch(await s.page.title(), /Aujourd/);
  assert.ok(!s.page.calls.some(c => c.includes('/days'))); assert.deepEqual(s.page.live, ['documents']); assert.deepEqual(s.problems, []); await s.close();
});
test('the project still shows when the list of the day fails, and the page says so', async () => {
  await online.db.exec('alter table public.days rename to days_away'); const s = await open('owner', 'aujourdhui'); assert.match(await s.page.innerText('#main'), /La liste ne se charge pas/); await s.page.click('#side a[href="#tableau"]'); await s.page.waitForSelector('.score'); await s.close(); await online.db.exec('alter table public.days_away rename to days');
});
test('the list of the day fits on a phone', async () => { await days([0, 'features/RES-2', 'features/RES-3']); const s = await open('owner', 'aujourdhui', { context: { viewport: { width: 390, height: 844 } } }); await s.page.waitForSelector('.mt-row'); assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await s.page.click('[data-act=more]'); assert.equal(await s.page.locator('#morenav a[href="#aujourdhui"]').count(), 1); await s.close(); });
test('an old session asks to sign in again, and shows nothing', async () => {
  await online.db.exec("create or replace function private.session_ok() returns boolean language sql as 'select false'");
  const s = await open('reader'); assert.match(await s.text(), /Reconnectez-vous/); assert.doesNotMatch(await s.text(), SECRET); assert.equal(await s.page.locator('[data-act=signin]').count(), 2); assert.equal(await s.page.evaluate(() => localStorage.getItem('mt2-session')), null); await s.close();
});
