// The site in a real browser, on the fictive sample project.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../scripts/serve.mjs';
let site, browser; const PAGES = ['tableau', 'roadmap', 'gantt', 'fonctionnalites', 'historique', 'comptes-rendus', 'decisions', 'portes', 'tests', 'risques', 'f-RES-1', 'd-DEC-2', 'g-G1', 't-T-01', 'r-R-1', 'mission-4'];
before(async () => { site = await serve(); browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }); });
after(async () => { await browser?.close(); site?.close(); });
async function open(hash = '', opt = {}, prepare) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...opt }), page = await context.newPage(), problems = [], outside = [];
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
test('an original row opens', async () => { const s = await open('d-DEC-2'); await s.page.locator('details.orig summary').first().click(); await s.page.waitForFunction(() => /Deux modèles/.test(document.querySelector('.orig-body').innerText)); await s.close(); });
test('hostile text stays text', async () => {
  const s = await open('', {}, page => page.route('**/project.json', async r => { const d = await (await r.fetch()).json(), x = '<img src=x onerror="window.hacked=1">';
    Object.values(d.features).forEach(f => { f.title = x; f.summary = x; f.lot = x; (f.proofs || []).forEach(p => { p.ref = '"' + x; }); }); d.meta.project = x; d.missions.m03.title = x; d.history['h-8'].text = x; await r.fulfill({ json: d }); }));
  for (const p of PAGES) { await s.page.evaluate(h => { location.hash = h; }, p); await s.page.waitForTimeout(40); }
  assert.equal(await s.page.evaluate(() => window.hacked), undefined); assert.equal(await s.page.locator('img').count(), 0); await s.close();
});
test('empty and failing data have their own message', async () => {
  let s = await open('', {}, p => p.route('**/project.json', r => r.fulfill({ json: {} }))); assert.match(await s.text(), /Aucune donnée/); await s.close();
  s = await open('', {}, p => p.route('**/project.json', r => r.fulfill({ status: 500 }))); assert.match(await s.text(), /ne se chargent pas/); await s.close();
});
