// Mission Tracker, model: pure calculations on the project data. No DOM, so it can be tested alone.
(function (root) {
  'use strict';
  const STATUS = {
    a_faire: ['À faire', 'todo', 0], prete: ['Prête', 'todo', 1], en_cours: ['En cours', 'doing', 2], a_valider: ['À valider', 'review', 3], terminee: ['Terminée', 'done', 4],
    bloquee: ['Bloquée', 'blocked', 5],
    decidee: ['Décidée', 'done', 4], a_decider: ['À décider', 'review', 0], a_realiser: ['À réaliser', 'review', 0], realisee: ['Réalisée', 'done', 4], peut_attendre: ['Peut attendre', 'todo', 0],
    a_remplir: ['À remplir', 'todo', 0], remplie: ['Remplie', 'done', 4], franchie: ['Franchie', 'done', 4],
    specifie: ['Spécifié', 'todo', 0], execute: ['Exécuté', 'review', 3], reussi: ['Réussi', 'done', 4], echoue: ['Échoué', 'blocked', 5],
    ouvert: ['Ouvert', 'todo', 0], ferme: ['Fermé', 'done', 4],
  };
  const KINDS = { terminee: 'Réalisation', validee: 'Validation', decision: 'Décision', demarree: 'Démarrage', bloquee: 'Blocage', debloquee: 'Déblocage' };
  const PRIORITY = { haute: 'Haute', normale: 'Normale' };
  const pad = n => String(n).padStart(2, '0');
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '');
  /** "YYYY-MM-DD" is a local day (never UTC); a full timestamp keeps its instant. */
  const toDate = s => { if (!s) return null; const d = isDay(s) ? new Date(s + 'T00:00:00') : new Date(s); return isNaN(d) ? null : d; };
  const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return isoDay(d); };
  const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
  const list = o => Object.entries(o || {}).map(([id, d]) => ({ id, ...d })).sort((a, b) => (a.order || 0) - (b.order || 0));
  const num = x => (Number.isFinite(+x) ? +x : 0);

  function build(raw, today) {
    today = today || isoDay(new Date());
    const missions = Object.entries(raw.missions || {}).map(([id, d]) => ({ id, ...d })).sort((a, b) => a.order - b.order);
    const features = Object.entries(raw.features || {}).map(([id, d]) => ({ id, ...d, tasks: list(d.tasks) })).sort((a, b) => a.order - b.order);
    const reg = raw.registers || {}, items = k => (reg[k] && reg[k].items) || {};
    const meta = raw.meta || {};
    const byMission = {}; missions.forEach(m => { byMission[m.id] = m; m.features = []; });
    for (const f of features) {
      f.missionRef = byMission[f.mission]; if (f.missionRef) f.missionRef.features.push(f);
      f.isBlocked = !!f.blocked && f.status !== 'terminee';
      f.state = f.isBlocked ? 'bloquee' : f.status;
      f.done = f.status === 'terminee';
      f.tasksDone = f.tasks.filter(t => t.status === 'terminee').length;
      f.late = !f.done && isDay(f.targetEnd) && f.targetEnd < today;
      for (const t of f.tasks) { t.feature = f; t.isBlocked = !!t.blocked && t.status !== 'terminee'; t.state = t.isBlocked ? 'bloquee' : t.status; t.done = t.status === 'terminee'; }
    }
    let size = 0, points = 0;
    for (const m of missions) {
      m.total = m.features.length; m.doneCount = m.features.filter(f => f.done).length;
      m.share = m.total ? m.doneCount / m.total : 0; m.size = num(m.size);
      size += m.size; points += m.size * m.share;
      m.done = m.total > 0 && m.doneCount === m.total;
      m.active = !m.done && m.features.some(f => f.status === 'en_cours' || f.status === 'a_valider');
      m.isBlocked = !m.done && !!m.blocked;
      m.state = m.done ? 'terminee' : m.isBlocked ? 'bloquee' : m.active ? 'en_cours' : 'a_faire';
      const ends = m.features.map(f => f.finishedAt).filter(Boolean).sort();
      const starts = [m.startedAt, ...m.features.flatMap(f => [f.startedAt, f.finishedAt, ...f.tasks.map(t => t.finishedAt)])].filter(Boolean).sort();
      m.realStart = m.startedAt || (m.done || m.active ? starts[0] : ''); m.realEnd = m.done ? m.finishedAt || ends[ends.length - 1] : '';
      m.late = !m.done && isDay(m.targetEnd) && m.targetEnd < today;
    }
    const percent = size ? Math.round(points / size * 100) : 0;
    const count = s => features.filter(f => f.state === s).length;
    const totals = {
      features: features.length, tasks: features.reduce((n, f) => n + f.tasks.length, 0), done: features.filter(f => f.done).length,
      doing: features.filter(f => !f.isBlocked && (f.status === 'en_cours' || f.status === 'a_valider')).length, blocked: count('bloquee'),
    };
    totals.left = totals.features - totals.done - totals.doing - totals.blocked;
    const current = missions.find(m => m.active) || missions.find(m => !m.done && !m.isBlocked) || missions.find(m => !m.done) || missions[missions.length - 1];

    // progress over time: each finished feature adds its share of the mission's weight on its finish day
    const perDay = {};
    for (const f of features) if (f.done && isDay(f.finishedAt) && f.missionRef && size) perDay[f.finishedAt] = (perDay[f.finishedAt] || 0) + f.missionRef.size / f.missionRef.total / size * 100;
    let sum = 0; const curve = Object.keys(perDay).sort().map(day => ({ day, value: sum += perDay[day] }));

    const decisions = list(items('decisions')).map(d => {
      const open = d.status === 'a_decider' || d.status === 'a_realiser';
      return { ...d, open, late: open && isDay(d.dueDate) && d.dueDate < today, today: open && d.dueDate === today };
    });
    const gates = Object.entries(items('gates')).map(([id, g]) => {
      const conditions = list(g.conditions), filled = conditions.filter(c => c.status === 'remplie').length;
      return { id, ...g, conditions, filled, total: conditions.length, state: conditions.length && filled === conditions.length ? 'franchie' : 'a_remplir', targetDate: conditions.map(c => c.targetDate).filter(Boolean).sort().pop() || '' };
    }).sort((a, b) => a.order - b.order);
    const tests = list(items('tests')), risks = list(items('risks')).map(r => ({ ...r, level: num(r.probability) * num(r.impact) }));
    const history = Object.entries(raw.history || {}).map(([id, d]) => ({ id, ...d })).filter(h => toDate(h.at)).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const updatedAt = [history[0] && history[0].at, meta.updatedAt].filter(Boolean).sort((a, b) => toDate(a) - toDate(b)).pop() || '';

    // what blocks: missions first, then blocked features of missions that are not blocked themselves
    const blockers = {};
    const block = (b, holds) => {
      const gate = gates.find(g => (b.by || []).includes(g.id) && g.state !== 'franchie'), key = gate ? gate.id : b.reason;
      (blockers[key] = blockers[key] || { label: gate ? `Porte ${gate.id} fermée, ${gate.filled} ${gate.filled > 1 ? 'conditions' : 'condition'} sur ${gate.total}` : b.reason, missions: [], features: [], gate })[holds.kind].push(holds.ref);
    };
    missions.filter(m => m.isBlocked).forEach(m => block(m.blocked, { kind: 'missions', ref: m }));
    features.filter(f => f.isBlocked && f.missionRef && !f.missionRef.isBlocked).forEach(f => block(f.blocked, { kind: 'features', ref: f }));

    // consistency signals: they show a gap in the data, they never change it
    const signals = [];
    const signal = (it, text) => { (it.signals = it.signals || []).push(text); signals.push({ item: it, text }); };
    const hasProof = it => (it.proofs || []).length > 0;
    for (const f of features) {
      if (f.done && !f.finishedAt) signal(f, 'Terminée sans date');
      if (f.done && !hasProof(f) && !(f.tasks.length && f.tasks.every(hasProof))) signal(f, 'Terminée sans preuve');
      if (f.done && f.tasks.some(t => !t.done)) signal(f, 'Terminée avec une tâche non terminée');
      if (f.blocked && !f.blocked.reason) signal(f, 'Bloquée sans motif');
      if (!STATUS[f.status]) signal(f, 'Statut inconnu');
      if (!f.missionRef) signal(f, 'Mission inconnue');
      for (const t of f.tasks) {
        if (t.done && !t.finishedAt) signal(t, 'Terminée sans date');
        if (t.done && !hasProof(t)) signal(t, 'Terminée sans preuve');
        if (t.blocked && !t.blocked.reason) signal(t, 'Bloquée sans motif');
      }
    }

    // every id that a text or a link can name
    const index = {}, put = (id, kind, title, href, extra) => { index[id] = { id, kind, title, href, ...extra }; };
    missions.forEach(m => put(m.id, 'mission', m.title, '#mission-' + m.order, { state: m.state, item: m }));
    decisions.forEach(d => put(d.id, 'decision', d.actionTitle || d.title, '#d-' + d.id, { state: d.status, item: d }));
    gates.forEach(g => { put(g.id, 'gate', `Porte ${g.id} : ${g.title}`, '#g-' + g.id, { state: g.state, item: g }); });
    tests.forEach(t => put(t.id, 'test', t.title, '#t-' + t.id, { state: t.status, item: t }));
    risks.forEach(r => put(r.id, 'risk', r.title, '#r-' + r.id, { item: r }));
    features.forEach(f => { put(f.id, 'feature', f.title, '#f-' + f.id, { state: f.state, item: f }); f.tasks.forEach(t => { if (!index[t.id]) put(t.id, 'task', t.title, '#f-' + f.id, { state: t.state, item: t }); }); });

    // reverse links
    const usedBy = {}; const use = (from, to) => { (usedBy[to] = usedBy[to] || []).includes(from) || usedBy[to].push(from); };
    for (const f of features) for (const it of [f, ...f.tasks]) { (it.deps || []).forEach(x => use(it.id, x)); (it.testIds || []).forEach(x => use(it.id, x)); ((it.blocked || {}).by || []).forEach(x => use(it.id, x)); }
    for (const d of decisions) (d.unlockIds || []).forEach(x => use(d.id, x));
    for (const r of risks) (r.links || []).forEach(x => use(r.id, x));

    return { today, meta, missions, features, decisions, gates, tests, risks, history, totals, percent, points, size, current, curve, blockers: Object.values(blockers), signals, index, usedBy, updatedAt };
  }

  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").toLowerCase();
  /** Search everywhere: every word must be found; an exact id, then a title, come first. */
  function search(P, q) {
    const words = fold(q).split(/\s+/).filter(Boolean); if (!words.length) return [];
    if (!P.docs) {
      const doc = (kind, icon, id, title, sub, href, state, ...more) => ({ kind, icon, title, sub, href, state, id: fold(id), t: fold(title), all: fold([id, title, sub, ...more].join(' ')) });
      const M = f => (f.missionRef ? `Mission ${f.missionRef.order}` : '');
      const body = f => [f.description, f.summary, f.notes, f.lot, f.sourceId, f.originalTitle, f.acceptance, f.references, (f.proofs || []).map(p => `${p.type} ${p.ref} ${p.note || ''}`).join(' ')].join(' ');
      P.docs = [
        ...P.missions.map(m => doc('Missions et fonctionnalités', 'road', 'mission ' + m.order, m.title, `Mission ${m.order}`, '#mission-' + m.order, m.state, m.objective, m.short)),
        ...P.features.flatMap(f => [doc('Missions et fonctionnalités', 'list', f.id, f.title, [M(f), f.sourceId].filter(Boolean).join(', '), '#f-' + f.id, f.state, body(f)),
          ...f.tasks.map(t => doc('Tâches', 'list', t.id, t.title, [f.title, t.sourceId].filter(Boolean).join(', '), '#f-' + f.id, t.state, body(t)))]),
        ...P.decisions.map(d => doc('Décisions et actions', 'dec', d.id, d.actionTitle || d.title, d.id, '#d-' + d.id, d.status, d.title, d.notes, d.actionDescription, d.actionNotes, d.lots, d.unlocks)),
        ...P.gates.flatMap(g => [doc('Portes', 'gate', g.id, `${g.id} : ${g.title}`, `${g.filled} sur ${g.total} remplies`, '#g-' + g.id, g.state, 'porte'), ...g.conditions.map(c => doc('Portes', 'gate', c.id, c.title, `Condition de ${g.id}`, '#g-' + g.id, c.status, c.expectedProof, c.notes))]),
        ...P.tests.map(t => doc('Tests', 'test', t.id, t.title, `${t.id}, ${t.level}`, '#t-' + t.id, t.status, t.criteria, t.proof, t.notes, t.lots)),
        ...P.risks.map(r => doc('Risques', 'risk', r.id, r.title, `${r.id}, niveau ${r.level}`, '#r-' + r.id, '', r.mitigation, r.notes)),
        ...P.history.map(h => doc('Historique', 'hist', '', h.text, KINDS[h.kind] || '', h.item && P.index[h.item] ? '#f-' + h.item : '#historique', '', h.at)),
      ];
    }
    const whole = words.join(' ');
    return P.docs.map((d, i) => {
      if (!words.every(w => d.all.includes(w))) return null;
      const s = d.id === whole ? 100 : d.t.startsWith(whole) ? 60 : d.t.includes(whole) ? 50 : words.every(w => d.t.includes(w)) ? 40 : words.every(w => d.id.includes(w)) ? 30 : 10;
      return { d, s, i };
    }).filter(Boolean).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.d);
  }

  const MODEL = { STATUS, KINDS, PRIORITY, build, search, fold, isoDay, isDay, toDate, addDays, daysBetween };
  if (typeof module !== 'undefined' && module.exports) module.exports = MODEL; else root.MODEL = MODEL;
})(typeof window === 'undefined' ? globalThis : window);
