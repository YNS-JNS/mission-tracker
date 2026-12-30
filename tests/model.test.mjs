// The calculations, on the fictive sample project and at a fixed day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../site/js/model.js');
const raw = JSON.parse(readFileSync(new URL('../site/demo/project.json', import.meta.url)));
const TODAY = '2026-01-15', copy = () => structuredClone(raw), P = M.build(copy(), TODAY);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} should be ${b}`);

test('counts', () => assert.deepEqual(P.totals, { features: 10, tasks: 5, done: 4, doing: 1, blocked: 1, left: 4 }));
test('progress: finished features weighted by mission size', () => { assert.equal(P.size, 10); near(P.points, 5); assert.equal(P.percent, 50); });
test('an unfinished feature counts for nothing, even almost done', () => { const r = copy(); r.features['RES-2'].status = 'a_valider'; near(M.build(r, TODAY).points, 5); });
test('finishing one feature of three adds a third of the mission', () => { const r = copy(); r.features['RES-2'].status = 'terminee'; near(M.build(r, TODAY).points, 5 + 2 / 3); });
test('the curve ends at the progress', () => assert.equal(Math.round(P.curve.at(-1).value), P.percent));
test('mission states', () => assert.deepEqual(P.missions.map(m => m.state), ['terminee', 'terminee', 'en_cours', 'bloquee', 'a_faire']));
test('current mission', () => assert.equal(P.current.id, 'm03'));
test('late means past and not finished', () => {
  assert.deepEqual(P.features.filter(f => f.late).map(f => f.id), ['RES-3']);
  assert.deepEqual(P.decisions.filter(d => d.late).map(d => d.id), ['DEC-2']);
  assert.deepEqual(P.decisions.filter(d => d.today).map(d => d.id), ['DEC-3']);
  assert.deepEqual(M.build(copy(), '2026-01-16').decisions.filter(d => d.late).map(d => d.id), ['DEC-2', 'DEC-3']);
});
test('a gate is ready when every condition is met, and open only once its opening is written', () => {
  assert.deepEqual(P.gates.map(g => [g.id, g.filled, g.total, g.state]), [['G0', 1, 1, 'franchie'], ['G1', 1, 2, 'a_remplir']]);
  const r = copy(), c = r.registers.gates.items.G1.conditions, state = () => M.build(r, TODAY).gates[1].state, label = () => M.build(r, TODAY).blockers.find(b => b.gate?.id === 'G1')?.label;
  assert.match(label(), /fermée/); c['G1-1'].status = 'bloquee'; assert.equal(state(), 'bloquee'); c['G1-1'].status = 'remplie'; assert.equal(state(), 'prete'); assert.match(label(), /prête, ouverture à prononcer/);
  c['G1-1'].status = c['G1-2'].status = 'franchie'; assert.equal(state(), 'franchie'); assert.equal(label(), undefined);
});
test('lots: planned ones first, counted from the features and tasks that name them', () => {
  assert.deepEqual(P.lots.map(l => [l.id, l.planned, l.done, l.total]), [['L1', true, 2, 2], ['L2', true, 2, 2], ['L3', true, 0, 3], ['L4', true, 0, 2], ['L5', false, 0, 1]]);
  const r = copy(); r.features['RES-1'].tasks.avis.lot = 'L1'; r.features['BOR-2'].blocked = { reason: 'x' }; const Q = M.build(r, TODAY), at = id => Q.lots.find(l => l.id === id);
  assert.equal(at('L1').total, 3); assert.equal(at('L4').blocked, M.build(copy(), TODAY).lots[3].blocked + 1); assert.equal(Q.lots.reduce((n, l) => n + l.total, 0), Q.units.length);
  delete r.registers.lots; assert.deepEqual(M.build(r, TODAY).lots.map(l => l.id), ['L1', 'L2', 'L3', 'L4', 'L5']);
});
test('a lot is a link like any item, and never hides an item of the same name', () => {
  assert.equal(P.index.L3.href, '#l-L3'); assert.deepEqual(P.usedBy.L3, ['OUV-1']); assert.equal(M.search(P, 'lot l3')[0].href, '#l-L3');
  const r = copy(); r.features['RES-2'].lot = 'G1'; assert.equal(M.build(r, TODAY).index.G1.kind, 'gate');
});
test('each breakdown adds up to its register', () => {
  const total = k => P.spreads[k].reduce((n, x) => n + x[1], 0); assert.equal(total('tasks'), P.units.length); assert.equal(total('tests'), P.tests.length); assert.equal(total('decisions'), P.decisions.filter(d => d.isDecision).length); assert.equal(total('actions'), P.decisions.filter(d => d.isAction).length);
  const r = copy(); r.registers.tests.items['T-04'].status = 'implemente'; assert.ok(M.build(r, TODAY).spreads.tests.some(([k, n]) => k === 'implemente' && n === 1));
});
test('decision, action, or both, with or without a row of the sheet', () => {
  const r = copy(), i = r.registers.decisions.items; i['N-1'] = { title: 'x', status: 'non_arbitree' }; i['N-2'] = { title: 'x', actionTitle: 'x', status: 'en_cours' }; i['N-3'] = { title: 'x', status: 'a_decider', decisionRow: 9, actionRow: 3 };
  const Q = M.build(r, TODAY), of = id => { const d = Q.decisions.find(x => x.id === id); return [d.isDecision, d.isAction, d.open]; };
  assert.deepEqual(of('N-1'), [true, false, true]); assert.deepEqual(of('N-2'), [false, true, true]); assert.deepEqual(of('N-3'), [true, true, true]);
});
test('priority stays visible until the work is finished', () => { const c = id => P.features.find(f => f.id === id).critical; assert.equal(c('RES-1'), true); assert.equal(c('CAT-2'), false, 'finished'); assert.equal(c('RES-3'), false); });
test('the highest risks come first, without the closed ones', () => { const r = copy(); r.registers.risks.items[P.topRisks[0].id].status = 'ferme'; assert.deepEqual(P.topRisks.map(x => x.level), [9, 4, 3]); assert.deepEqual(M.build(r, TODAY).topRisks.map(x => x.level), [4, 3]); });
test('risk level is probability times impact', () => assert.deepEqual(P.risks.map(r => r.level), [9, 4, 3]));
test('the sample raises no warning', () => assert.deepEqual(P.signals.map(s => s.text), []));
test('finished without date, proof or finished tasks is reported', () => {
  const r = copy(); r.features['RES-1'].status = 'terminee'; const got = M.build(r, TODAY).signals.map(s => s.text);
  for (const s of ['Terminé sans date', 'Terminé sans preuve', 'Terminé avec une sous-tâche non terminée']) assert.ok(got.includes(s), s);
});
const flows = (r = copy(), day = TODAY) => { const Q = M.build(r, day), of = id => Q.index[id].item; return [Q, of]; };
test('departures: possible, waiting, blocked, or not known', () => {
  const [Q, of] = flows(); assert.deepEqual(['RES-1', 'RES-2', 'RES-3', 'BOR-1', 'BOR-2', 'OUV-1', 'CAT-1'].map(id => of(id).flow), ['en_cours', 'attend', 'possible', 'attend', 'attend', 'attend', '']);
  assert.deepEqual(of('RES-2').waits, ['RES-1']); assert.deepEqual([...of('BOR-1').waits].sort(), ['DEC-2', 'G1', 'm03']); assert.ok(of('BOR-2').waits.includes('G1')); assert.equal(of('annuler').flow, 'possible');
  assert.equal(of('RES-1').awaited, 1); const r = copy(); delete r.missions.m05.deps; delete r.features['OUV-1'].deps; assert.equal(flows(r)[1]('OUV-1').flow, 'a_preciser', 'nothing says what it needs'); assert.ok(Q.week.possible.every(x => x.known));
});
test('a dependency is met by what finishes it: item, decision, gate, test or whole lot', () => {
  const r = copy(), f = r.features['RES-3'], flow = (...deps) => { f.deps = deps; return flows(r)[1]('RES-3').flow; };
  for (const id of ['CAT-1', 'DEC-1', 'G0', 'T-01', 'L1', 'm01', 'index']) assert.equal(flow(id), 'possible', id); for (const id of ['RES-1', 'DEC-2', 'DEC-4', 'G1', 'T-03', 'L4', 'm05']) assert.equal(flow(id), 'attend', id);
  assert.equal(flow('INCONNU'), 'possible', 'falls back on its mission'); assert.equal(flow('R-1'), 'possible'); r.features['RES-1'].status = r.features['RES-2'].status = 'terminee'; f.lot = 'L3'; assert.equal(flow('L3'), 'possible', 'a lot does not wait for itself');
});
test('a task that names its own dependencies follows them, unless its feature is really held', () => {
  const r = copy(); r.features['OUV-1'].tasks = { a: { title: 'a', status: 'a_faire', deps: ['DEC-1'] }, b: { title: 'b', status: 'a_faire' } }; const flow = id => flows(r)[1](id).flow; assert.deepEqual([flow('a'), flow('b')], ['attend', 'attend']);
  delete r.features['OUV-1'].deps; assert.deepEqual([flow('a'), flow('b')], ['possible', 'attend'], 'only the order of the missions holds the feature'); r.features['OUV-1'].blocked = { reason: 'x' }; assert.equal(flow('a'), 'attend');
});
test('a block whose causes are gone is reported, and stays until someone removes it', () => {
  const r = copy(); r.features['RES-3'].blocked = { reason: 'x', by: ['DEC-1'] }; let [Q, of] = flows(r); assert.equal(of('RES-3').unlocked, true); assert.equal(of('RES-3').flow, 'attend'); assert.ok(Q.week.check.includes(of('RES-3')));
  r.features['RES-3'].blocked.by = ['DEC-1', 'DEC-2']; assert.equal(flows(r)[1]('RES-3').unlocked, false); delete r.features['RES-3'].blocked.by; assert.equal(flows(r)[1]('RES-3').unlocked, false);
});
test('dates that cannot hold together', () => {
  const kinds = set => { const r = copy(); set(r.features['RES-2'], r); return flows(r)[1]('RES-2').clashes.map(c => c.kind); };
  assert.deepEqual(kinds(() => {}), []); assert.deepEqual(kinds(f => { f.targetEnd = '2026-01-21'; }), ['dep']); assert.deepEqual(kinds(f => { f.targetEnd = '2026-01-22'; }), []); assert.deepEqual(kinds(f => { f.targetStart = '2026-02-01'; f.targetEnd = '2026-01-30'; }), ['order']);
  assert.deepEqual(kinds(f => { f.targetEnd = '2026-02-10'; }), ['mission']); assert.deepEqual(kinds((f, r) => { f.targetEnd = '2026-01-21'; Object.assign(r.features['RES-1'], { status: 'terminee' }); }), [], 'what is finished holds nothing');
});
test('this week goes from today to six days later, and shows each thing once', () => {
  const [Q] = flows(), W = Q.week; assert.deepEqual([W.from, W.to], ['2026-01-15', '2026-01-21']); assert.deepEqual(W.late.map(x => x.href), ['#f-RES-3', '#d-DEC-2']); assert.deepEqual(W.due.map(x => x.href), ['#d-DEC-3']);
  assert.ok(flows(copy(), '2026-01-16')[0].week.due.some(x => x.href === '#f-RES-1')); assert.deepEqual(W.doing.map(x => x.id), ['RES-1', 'avis']); const all = [...W.doing, ...W.possible]; assert.equal(new Set(all).size, all.length); assert.ok(!all.some(x => x.done));
  const late = flows(copy(), '2026-01-31')[0].week.late; assert.ok(late.some(x => x.type === 'Porte' && x.sub === 'G1, 1 condition à remplir')); assert.ok(late.some(x => x.type === 'Objectif')); assert.ok(late.some(x => x.type === 'Epic'));
});
test('pace: each finished ticket once, on its week, and an average without the current week', () => {
  const R = P.pace; assert.deepEqual(R.weeks.map(w => [w.from, w.done, w.now]), [['2025-12-08', 2, false], ['2025-12-15', 1, false], ['2025-12-22', 0, false], ['2025-12-29', 1, false], ['2026-01-05', 1, false], ['2026-01-12', 1, true]]);
  assert.equal(R.perWeek, 1); assert.equal(R.timed, 5); assert.equal(R.days, 8, 'first and last day included: 8, 5, 5, 11, 11');
  const r = copy(); delete r.features['CAT-1'].startedAt; const Q = M.build(r, TODAY).pace; assert.equal(Q.days, null, 'four are not enough'); assert.equal(Q.timed, 4); assert.equal(M.build(r, '2026-06-15').pace.weeks.length, 8);
  assert.deepEqual(M.build({}, TODAY).pace, { weeks: [], whole: 0, perWeek: null, timed: 0, days: null }); r.features['CAT-1'].finishedAt = '2026-02-20'; assert.equal(M.build(r, TODAY).pace.weeks.at(-1).from, '2026-01-12', 'a date in the future is not counted');
});
test('comments are found by the search', () => { assert.equal(M.search(P, 'second fournisseur')[0].href, '#d-DEC-2'); assert.ok(M.search(P, 'relu par l’accueil').some(x => x.href === '#f-RES-1')); });
test('empty database', () => { const Q = M.build({}, TODAY); assert.equal(Q.percent, 0); assert.equal(Q.missions.length, 0); });
test('search: exact id first, accents ignored', () => {
  assert.equal(M.search(P, 'dec-2')[0].href, '#d-DEC-2'); assert.ok(M.search(P, 'RESERVER').length); assert.equal(M.search(P, 'zzzz').length, 0);
});
test('a day is local, in every time zone', () => { assert.equal(M.addDays('2025-12-31', 1), '2026-01-01'); assert.equal(M.isoDay(M.toDate('2026-01-15')), '2026-01-15'); assert.equal(M.daysBetween('2026-01-15', '2026-04-15'), 90); });

test('codes: an item keeps its title and takes the explanation of its family', () => {
  const x = M.explain(P, 'DEC-2'); assert.equal(x.title, raw.registers.decisions.items['DEC-2'].title); assert.equal(x.kind, 'Décision'); assert.equal(x.href, '#d-DEC-2'); assert.ok(x.text && x.context);
  assert.equal(M.explain(P, 'PR').title, 'Pull request (demande de fusion)'); assert.equal(M.explain(P, 'DEC-99').title, 'Décision', 'a code without an item is still explained'); assert.equal(M.explain(P, 'INCONNU'), null); assert.equal(M.explain(P, 'calendrier'), null);
});
test('codes: only whole codes are found, the longest first, and the most precise explanation wins', () => {
  const r = copy(), g = r.registers.glossary.items; const w = (title, code) => ({ title, text: 't', context: 'c', ...(code && { code }) });
  Object.assign(g, { 'SFS-N': w('Règle', 'SFS-@-#'), 'SFS-GES-01': w('Geste'), 'TTI-N': w('Test d’intégration', 'TT-I#'), TT: w('Test technique'), C10: w('Chapitre'), 'C10.1': w('Tableau'), ENGAGEE: w('État', 'ENGAGÉE') });
  const p = M.build(r, TODAY), found = s => [...s.matchAll(M.codes(p).find)].map(m => m[0]);
  assert.deepEqual(found('SFS-GES-01, SFS-OPT-02 ; TT-I7 et TT-I*, TT-*. APRÈS PRIX PR-A xPR C10.1 C10. V2.73 ENGAGÉE.'), ['SFS-GES-01', 'SFS-OPT-02', 'TT-I7', 'TT-I*', 'TT', 'C10.1', 'C10', 'ENGAGÉE']);
  assert.equal(M.explain(p, 'SFS-GES-01').title, 'Geste'); assert.equal(M.explain(p, 'SFS-GES-01').kind, 'Règle'); assert.equal(M.explain(p, 'SFS-OPT-02').title, 'Règle'); assert.equal(M.explain(p, 'TT-I*').title, 'Test d’intégration');
  delete r.registers.glossary; const none = M.build(r, TODAY); assert.equal(M.codes(none).find, null, 'a project without a glossary shows as before');
});
test('codes: the search finds them', () => assert.ok(M.search(P, 'pull request').some(x => x.href === '#c-PR')));

test('the list of the day links to existing work and changes no figure', () => {
  const f = (status, more) => ({ title: status, mission: 'm1', status, ...more }), raw = { missions: { m1: { title: 'M', order: 1 } }, features: { A: f('en_cours'), B: f('terminee', { finishedAt: '2026-01-14', proofs: [{ type: 'pr', ref: '1' }] }), C: f('a_faire', { tasks: { c1: { title: 'c1', status: 'a_faire' } } }) } };
  const plain = M.build(raw, '2026-01-15'), of = days => M.build({ ...raw, days }, '2026-01-15'), T = (...l) => l.map(target => ({ target })), A = 'features/A', B = 'features/B', c1 = 'features/C/tasks/c1';
  assert.equal(plain.daily, null); let P = of([{ day: '2026-01-15', items: T(A, c1) }, { day: '2026-01-14', items: T(A, B) }, { day: '2026-01-13', items: T(A, B) }, { day: '2026-01-11', items: T(c1) }]);
  assert.equal(P.percent, plain.percent); assert.deepEqual(P.totals, plain.totals); assert.equal(P.daily.ready, true); assert.deepEqual(P.daily.items.map(x => [x.item.id, x.since]), [['A', '2026-01-13'], ['c1', '2026-01-15']]);
  assert.deepEqual(P.daily.past.map(d => d.items.map(x => x.done)), [[false, true], [false, false], [false]], 'finished counts from its own day');
  P = of([{ day: '2026-01-16', items: T(c1) }, { day: '2026-01-14', items: T(A, B, 'features/GONE') }]); assert.equal(P.daily.ready, false); assert.deepEqual(P.daily.items.map(x => x.item.id), ['A']); assert.deepEqual(of([]).daily.items, []);
});
