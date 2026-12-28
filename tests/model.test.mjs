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
test('a gate opens when every condition is met', () => {
  assert.deepEqual(P.gates.map(g => [g.id, g.filled, g.total, g.state]), [['G0', 1, 1, 'franchie'], ['G1', 1, 2, 'a_remplir']]);
  const r = copy(); r.registers.gates.items.G1.conditions['G1-1'].status = 'remplie'; assert.equal(M.build(r, TODAY).gates[1].state, 'franchie');
});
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
