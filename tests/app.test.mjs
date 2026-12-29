// The site in a real browser, on the fictive sample project.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
let site, browser; const PAGES = ['tableau', 'semaine', 'roadmap', 'gantt', 'fonctionnalites', 'historique', 'comptes-rendus', 'decisions', 'portes', 'tests', 'risques', 'lots', 'regles', 'codes', 'c-PR', 'c-DEC-2', 'l-L3', 'f-RES-1', 'd-DEC-2', 'g-G1', 't-T-01', 'r-R-1', 'mission-4'];
before(async () => { site = await serve(); browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }); });
after(async () => { await browser?.close(); site?.close(); });
async function open(hash = '', opt = {}, prepare) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce', ...opt }), page = await context.newPage(), problems = [], outside = [];
  page.on('pageerror', e => problems.push(String(e))); page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('request', r => { const u = r.url(); if (!u.startsWith(site.url) && !/^(data|blob):/.test(u)) outside.push(u); });
  await page.route('**/js/config.js', r => r.fulfill({ contentType: 'text/javascript', body: "window.CONFIG = { url: '', key: '', providers: [] };" })); // the sample, whatever the site is connected to
  if (prepare) await prepare(page);
  await page.goto(site.url + (hash && '#' + hash)); await page.waitForSelector('h1, .mt-state');
  return { page, problems, outside, text: () => page.innerText('#main'), close: () => context.close() };
}
for (const [name, width] of [['desktop', 1280], ['tablet', 834], ['phone', 390]]) test(`every page shows on ${name}, without error, overflow or outside request`, async () => {
  const s = await open('', { viewport: { width, height: 844 } });
  for (const p of PAGES) {
    await s.page.evaluate(h => { location.hash = h; }, p); await s.page.waitForTimeout(40);
    assert.ok((await s.page.locator('h1').count()) > 0, p + ' has a title'); assert.ok(!(await s.text()).includes('introuvable'), p + ' exists');
    assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), p + ' overflows');
  }
  assert.deepEqual(s.problems, []); assert.deepEqual(s.outside, []); await s.close();
});
test('every internal link leads somewhere', async () => {
  const s = await open(), links = new Set();
  for (const p of PAGES) { await s.page.evaluate(h => { location.hash = h; }, p); await s.page.waitForTimeout(40); for (const h of await s.page.evaluate(() => [...document.querySelectorAll('#main a[href^="#"]')].map(a => a.getAttribute('href')).filter(x => x.length > 1))) links.add(h); }
  assert.ok(links.size > 20);
  for (const h of links) { await s.page.evaluate(x => { location.hash = x; }, h); await s.page.waitForTimeout(15); assert.ok(!(await s.text()).includes('Page introuvable'), h); }
  await s.close();
});
test('search by keyboard opens the item', async () => {
  const s = await open(); await s.page.keyboard.press('Control+k'); await s.page.fill('#q', 'dec-2'); await s.page.keyboard.press('Enter');
  await s.page.waitForFunction(() => location.hash === '#d-DEC-2'); await s.close();
});
test('the theme is remembered', async () => {
  const s = await open(); await s.page.click('text=Thème clair'); await s.page.reload(); await s.page.waitForSelector('h1');
  assert.equal(await s.page.evaluate(() => document.documentElement.dataset.look), 'light'); await s.close();
});
test('CSV and PDF exports', async () => {
  const s = await open('fonctionnalites'), save = async act => { const [d] = await Promise.all([s.page.waitForEvent('download'), s.page.click(`[data-act=${act}]`)]); return readFile(await d.path()); };
  const csv = (await save('csv-features')).toString('utf8').trim().split('\r\n'); assert.equal(csv.length, 1 + 10 + 5);
  await s.page.evaluate(() => { location.hash = 'comptes-rendus'; }); assert.equal((await save('pdf-report')).subarray(0, 5).toString(), '%PDF-');
  assert.deepEqual(s.problems, []); await s.close();
});
test('lots: the table, one lot, and its export', async () => {
  const s = await open('lots'); assert.match(await s.text(), /4 tickets terminés sur 10, soit 40 %/); assert.match(await s.text(), /Selon la porte G1/); assert.match(await s.text(), /Lots ajoutés en cours de route/); assert.deepEqual(await s.page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map(x => x.id); return ids.filter((x, i) => ids.indexOf(x) !== i); }), []);
  const [d] = await Promise.all([s.page.waitForEvent('download'), s.page.click('[data-act=csv-lots]')]); assert.equal((await readFile(await d.path())).toString('utf8').trim().split('\r\n').length, 1 + 5);
  await s.page.click('#main a[href="#l-L3"]'); await s.page.waitForSelector('text=Lot L3 : Réservation en ligne'); assert.match(await s.text(), /Attendu par/); assert.deepEqual(s.problems, []); await s.close();
});
test('registers: filter by word and by choice, clear, and export what is shown', async () => {
  const s = await open('risques'), rows = () => s.page.locator('.mt-table tbody tr').count(); assert.equal(await rows(), 3);
  await s.page.fill('#risques-texte', 'reseau'); assert.equal(await rows(), 1); assert.equal(await s.page.evaluate(() => document.activeElement.id), 'risques-texte');
  const [d] = await Promise.all([s.page.waitForEvent('download'), s.page.click('[data-act=csv-risks]')]); assert.equal((await readFile(await d.path())).toString('utf8').trim().split('\r\n').length, 2);
  await s.page.click('[data-act=clear-risques]'); assert.equal(await rows(), 3); await s.page.selectOption('#risques-responsable', 'Accueil'); assert.equal(await rows(), 1);
  await s.page.evaluate(() => { location.hash = 'decisions'; }); await s.page.selectOption('#decisions-lot', 'L4'); assert.equal(await s.page.locator('.dr').count(), 1);
  await s.page.evaluate(() => { location.hash = 'd-DEC-1'; }); await s.page.waitForFunction(() => document.querySelectorAll('.dr').length > 1); // a link to a hidden item shows it
  await s.page.evaluate(() => { location.hash = 'tests'; }); await s.page.fill('#tests-texte', 'zzz'); assert.match(await s.text(), /Aucun test avec ces filtres/); assert.deepEqual(s.problems, []); await s.close();
});
test('a column sorts up, then down, then goes back', async () => {
  const s = await open('risques'), first = () => s.page.locator('.mt-table tbody tr th a').first().innerText(), was = await first(), sort = () => s.page.click('#sort-risques-3'), state = () => s.page.getAttribute('.mt-table th:nth-child(4)', 'aria-sort');
  await sort(); assert.equal(await state(), 'ascending'); assert.notEqual(await first(), was); assert.equal(await s.page.evaluate(() => document.activeElement.id), 'sort-risques-3'); await sort(); assert.equal(await state(), 'descending'); assert.equal(await first(), was); await sort(); assert.equal(await state(), 'none'); await s.close();
});
test('an original row opens', async () => { const s = await open('d-DEC-2'); await s.page.locator('details.orig summary').first().click(); await s.page.waitForFunction(() => /Deux modèles/.test(document.querySelector('.orig-body').innerText)); await s.close(); });
test('with a final copy, the original row comes from it', async () => {
  const s = await open('d-DEC-2', {}, page => page.route('**/project.json', async r => { const d = await (await r.fetch()).json(); d.meta.finalCopy = '2026-01-14'; for (const k of Object.keys(d.originals)) { d.originals['final-' + k] = structuredClone(d.originals[k]); for (const row of Object.values(d.originals['final-' + k].rows)) row[1] = 'Seconde copie'; } await r.fulfill({ json: d }); }));
  await s.page.locator('details.orig summary').first().click(); await s.page.waitForFunction(() => /Seconde copie/.test(document.querySelector('.orig-body').innerText)); assert.deepEqual(s.problems, []); await s.close();
});
test('this week: what is late, what comes, what can start', async () => {
  const s = await open('semaine'), panel = t => s.page.locator('.mt-panel', { has: s.page.locator(`h2:text-is("${t}")`) }).innerText();
  assert.match(await panel('En retard'), /Retrait au comptoir|DEC-2/); assert.match(await panel('En cours'), /Réserver un livre/); assert.match(await panel('Possible maintenant'), /Annuler une réservation/); assert.equal(await s.page.locator('h2:text-is("À vérifier")').count(), 0);
  await s.page.evaluate(() => { location.hash = 'f-RES-2'; }); assert.match(await s.text(), /Attend : Réserver un livre/); assert.deepEqual(s.problems, []); await s.close();
});
test('the possible features have their own tab', async () => {
  const s = await open('fonctionnalites'); await s.page.click('[data-set=featTab][data-value=possibles]'); assert.equal(await s.page.locator('.mt-table tbody tr').count(), 1); await s.close();
});
test('the journal opens on demand, with words instead of codes', async () => {
  const s = await open('f-RES-1'), box = s.page.locator('details[data-changes] .orig-body'); assert.match(await box.textContent(), /Chargement/); await s.page.click('details[data-changes] summary');
  await s.page.waitForFunction(() => /En revue/.test(document.querySelector('details[data-changes] .orig-body').innerText)); const t = await box.innerText(); assert.match(t, /Avant : En cours/); assert.match(t, /Échéance/); assert.doesNotMatch(t, /a_valider|en_cours|targetEnd|\[object/);
  await s.page.evaluate(() => { location.hash = 'r-R-1'; }); await s.page.click('details[data-changes] summary'); await s.page.waitForSelector('text=Aucune modification enregistrée'); assert.deepEqual(s.problems, []); await s.close();
});
test('the page speaks with one vocabulary', async () => {
  const s = await open(); for (const p of PAGES) { await s.page.evaluate(h => { location.hash = h; }, p); await s.page.waitForTimeout(40); assert.deepEqual((await s.page.innerText('#shell')).replaceAll('Mission Tracker', '').match(/\bmissions?\b|fonctionnalité|comptes rendus|\bgantt\b|(?<!sous-)tâches?(?!\p{L})/iu), null, p); }
  const nav = await s.page.innerText('#side'); for (const w of ['Backlog', 'Chronologie', 'Activité', 'Rapports']) assert.ok(nav.includes(w), w); await s.close();
});
test('motion follows the reader, never a refresh, and stops when the system asks for calm', async () => {
  const moving = s => s.page.evaluate(() => document.getAnimations().filter(a => !(a instanceof CSSTransition)).length), s = await open('risques', { reducedMotion: 'no-preference' }); await s.page.waitForTimeout(700); assert.equal(await moving(s), 0, 'nothing keeps moving');
  await s.page.fill('#risques-texte', 'a'); assert.equal(await moving(s), 0, 'typing does not move the list'); await s.page.keyboard.press('Control+k'); assert.ok(await moving(s) > 0); await s.close();
  const c = await open('tableau', { reducedMotion: 'reduce' }); await c.page.keyboard.press('Control+k'); assert.equal(await moving(c), 0); assert.deepEqual(c.problems, []); await c.close();
});
test('another page glides in the direction of the menu, the mark follows, and the last one asked for wins', async () => {
  const s = await open('tableau', { reducedMotion: 'no-preference' }), go = h => s.page.evaluate(x => { location.hash = x; }, h); await s.page.waitForTimeout(700);
  const seen = async (h, title) => {
    await go(h); await s.page.waitForFunction(() => document.getAnimations().some(a => a.animationName === 'page-in')); await s.page.waitForSelector(`h1:text-is("${title}")`);
    const r = await s.page.evaluate(() => { const all = document.getAnimations(), end = Math.max(...all.map(a => a.effect.getComputedTiming().endTime)), mark = all.find(a => a.effect.pseudoElement === '::before'); return [document.documentElement.dataset.go, end <= 300, mark && mark.effect.target.textContent.trim(), Math.sign(parseFloat(mark?.effect.getKeyframes()[0].transform.slice(11)))]; });
    await s.page.waitForFunction(() => !document.getAnimations().length, null, { timeout: 1500 }); return r;
  };
  assert.deepEqual(await seen('risques', 'Risques'), ['next', true, 'Risques', -1]); assert.deepEqual(await seen('gantt', 'Chronologie'), ['back', true, 'Chronologie', 1]);
  await s.page.evaluate(() => { for (const h of ['lots', 'tests', 'regles', 'historique']) { location.hash = h; } }); await s.page.waitForSelector('h1:text-is("Activité")'); await s.page.waitForTimeout(500); assert.equal(await s.page.innerText('h1'), 'Activité'); assert.equal(await s.page.title(), 'Activité, Mission Tracker'); assert.equal(await s.page.evaluate(() => scrollY), 0);
  await s.page.evaluate(() => { document.startViewTransition = undefined; }); await go('lots'); await s.page.waitForSelector('h1:text-is("Avancement par lot")'); assert.deepEqual(s.problems, []); await s.close();
});
test('comments, the latest first; the pace; and the week in the report', async () => {
  const s = await open('f-RES-1'), body = () => s.page.innerText('main'); const c = await s.page.locator('section:has(> .row > h2:text-is("Commentaires")) .cmt').allInnerTexts(); assert.equal(c.length, 2); assert.match(c[0], /sept jours/); assert.match(c[1], /mis de côté/); await s.page.click('summary:text-is("1 commentaire")'); assert.match(await body(), /relu par l’accueil/);
  const go = async (h, title) => { await s.page.evaluate(x => { location.hash = x; }, h); await s.page.waitForSelector(`h1:text-is("${title}")`); }; await go('d-DEC-2', 'Décisions et actions'); assert.match(await body(), /second fournisseur/);
  await go('tableau', 'Où en est le projet'); assert.match(await s.page.getAttribute('.pace', 'aria-label'), /semaine en cours, \d$/); assert.match(await body(), /En moyenne, [\d,]+ tickets? terminés? par semaine complète, sur \d semaines\. Un ticket prend 8 jours en moyenne/);
  await go('comptes-rendus', 'Rapports'); const r = await s.page.innerText('.paper'); for (const t of ['En retard', 'À faire d’ici sept jours', 'Rythme', 'Points d’attention']) assert.ok(r.includes(t), t); assert.deepEqual(s.problems, []); await s.close();
});
test('hostile text stays text', async () => {
  const s = await open('', {}, page => page.route('**/project.json', async r => { const d = await (await r.fetch()).json(), x = '<img src=x onerror="window.hacked=1">';
    Object.values(d.features).forEach(f => { f.title = x; f.summary = x; f.lot = x; f.priority = 'haute'; (f.proofs || []).forEach(p => { p.ref = '"' + x; }); }); d.meta.project = x; d.missions.m03.title = x; d.history['h-8'].text = x; d.features['RES-1'].reopened = [{ at: '2026-01-14', reason: x }]; d.changes['features/RES-1'].forEach(c => { c.title = x; c.fields = { title: { from: x, to: x + x }, blocked: { from: null, to: { reason: x } }, [x]: { from: x, to: 1 } }; }); for (const r of ['lots', 'rules', 'risks']) Object.values(d.registers[r].items).forEach(i => { i.title = i.text = i.notes = i.ownerRole = i.plannedText = x; }); await r.fulfill({ json: d }); }));
  for (const p of PAGES) { await s.page.evaluate(h => { location.hash = h; }, p); await s.page.waitForTimeout(40); }
  await s.page.evaluate(() => { location.hash = 'f-RES-1'; }); await s.page.click('details[data-changes] summary'); await s.page.waitForSelector('.chg');
  assert.equal(await s.page.evaluate(() => window.hacked), undefined); assert.equal(await s.page.locator('img').count(), 0); await s.close();
});
test('empty and failing data have their own message', async () => {
  let s = await open('', {}, p => p.route('**/project.json', r => r.fulfill({ json: {} }))); assert.match(await s.text(), /Aucune donnée/); await s.close();
  s = await open('', {}, p => p.route('**/project.json', r => r.fulfill({ status: 500 }))); assert.match(await s.text(), /ne se chargent pas/); await s.close();
});

test('a code is explained where it stands, by mouse and by keyboard, and its link still leads to its page', async () => {
  const s = await open('d-DEC-2'), card = s.page.locator('#code-card'), code = s.page.locator('.side-panel .mt-tag [data-code="DEC-2"]');
  await code.hover(); await card.waitFor(); const said = await card.innerText(); for (const x of ['DEC-2', 'Signification', 'Description', 'Contexte', 'Tous les codes']) assert.ok(said.includes(x), x);
  await s.page.mouse.move(2, 2); await card.waitFor({ state: 'hidden' });
  await code.focus(); await s.page.keyboard.press('Enter'); await card.waitFor(); assert.ok(await s.page.evaluate(() => document.activeElement.id === 'code-card')); await s.page.keyboard.press('Escape'); assert.ok(await card.isHidden()); assert.ok(await code.evaluate(x => x === document.activeElement), 'the reader is back where they were');
  await s.page.click('a.dr [data-code="DEC-3"]'); await s.page.waitForFunction(() => location.hash === '#d-DEC-3'); assert.deepEqual(s.problems, []); await s.close();
});
test('on a phone, a touch opens the explanation at the bottom of the screen', async () => {
  const s = await open('d-DEC-2', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), card = s.page.locator('#code-card');
  await s.page.locator('.side-panel .mt-tag [data-code="DEC-2"]').tap(); await card.waitFor(); const b = await card.boundingBox(); assert.ok(Math.abs(b.y + b.height - 844) < 2 && b.width >= 388); await card.locator('text=Tous les codes').tap(); await s.page.waitForFunction(() => location.hash === '#codes'); assert.ok(await card.isHidden()); await s.close();
});
test('the page of the codes explains a code that has no line of its own', async () => {
  const s = await open('codes'); await s.page.fill('#codes-texte', 'dec-2'); await s.page.waitForSelector('#main h2:has-text("DEC-2")'); assert.match(await s.text(), /Ouvrir la fiche/); await s.page.fill('#codes-texte', 'zzzz'); assert.match(await s.text(), /Aucun code ne correspond/); await s.page.click('#main button:has-text("Effacer") >> nth=0'); assert.match(await s.text(), /Familles de codes/); await s.close();
});
