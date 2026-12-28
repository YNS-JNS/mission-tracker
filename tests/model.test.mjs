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
  for (const s of ['Terminée sans date', 'Terminée sans preuve', 'Terminée avec une tâche non terminée']) assert.ok(got.includes(s), s);
});
test('empty database', () => { const Q = M.build({}, TODAY); assert.equal(Q.percent, 0); assert.equal(Q.missions.length, 0); });
test('search: exact id first, accents ignored', () => {
  assert.equal(M.search(P, 'dec-2')[0].href, '#d-DEC-2'); assert.ok(M.search(P, 'RESERVER').length); assert.equal(M.search(P, 'zzzz').length, 0);
});
test('a day is local, in every time zone', () => { assert.equal(M.addDays('2025-12-31', 1), '2026-01-01'); assert.equal(M.isoDay(M.toDate('2026-01-15')), '2026-01-15'); assert.equal(M.daysBetween('2026-01-15', '2026-04-15'), 90); });
