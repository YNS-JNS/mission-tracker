// Mission Tracker, model: pure calculations on the project data. No DOM, so it can be tested alone.
(function (root) {
  'use strict';
  const STATUS = {
    a_faire: ['À faire', 'todo', 0], prete: ['Sélectionné', 'todo', 1], en_cours: ['En cours', 'doing', 2], a_valider: ['En revue', 'review', 3], terminee: ['Terminé', 'done', 4],
    bloquee: ['Bloqué', 'blocked', 5],
    decidee: ['Décidée', 'done', 4], a_decider: ['À décider', 'review', 0], non_arbitree: ['Non arbitrée', 'review', 0], a_realiser: ['À réaliser', 'review', 0], realisee: ['Réalisée', 'done', 4], peut_attendre: ['Peut attendre', 'todo', 0],
    a_remplir: ['À remplir', 'todo', 0], remplie: ['Remplie', 'done', 4], franchie: ['Franchie', 'done', 4],
    specifie: ['Spécifié', 'todo', 0], implemente: ['Implémenté', 'doing', 2], execute: ['Exécuté', 'review', 3], reussi: ['Réussi', 'done', 4], echoue: ['Échoué', 'blocked', 5],
    ouvert: ['Ouvert', 'todo', 0], surveille: ['Surveillé', 'review', 1], survenu: ['Survenu', 'blocked', 5], ferme: ['Fermé', 'done', 4],
  };
  const KINDS = { terminee: 'Réalisation', validee: 'Validation', decision: 'Décision', demarree: 'Démarrage', bloquee: 'Blocage', debloquee: 'Déblocage' };
  const PRIORITY = { haute: 'Haute', normale: 'Moyenne' };
  const pad = n => String(n).padStart(2, '0');
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '');
  /** "YYYY-MM-DD" is a local day (never UTC); a full timestamp keeps its instant. */
  const toDate = s => { if (!s) return null; const d = isDay(s) ? new Date(s + 'T00:00:00') : new Date(s); return isNaN(d) ? null : d; };
  const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return isoDay(d); };
  const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
  const list = o => Object.entries(o || {}).map(([id, d]) => ({ id, ...d })).sort((a, b) => (a.order || 0) - (b.order || 0));
  /** Statuses that a register can take, in the order of the work. The first ones still wait for something. */
  const OPEN = ['a_decider', 'non_arbitree', 'a_realiser', 'en_cours'], MET = ['remplie', 'franchie'];
  const FLOW = {
    tasks: ['a_faire', 'prete', 'en_cours', 'a_valider', 'bloquee', 'terminee'], decisions: ['a_decider', 'non_arbitree', 'a_realiser', 'en_cours', 'peut_attendre', 'decidee', 'realisee'],
    actions: ['a_decider', 'a_realiser', 'en_cours', 'peut_attendre', 'decidee', 'realisee'], tests: ['specifie', 'implemente', 'execute', 'reussi', 'echoue'], risks: ['ouvert', 'surveille', 'survenu', 'ferme'], conditions: ['a_remplir', 'en_cours', 'bloquee', 'remplie', 'franchie'],
  };
  const ENOUGH = 5; // finished items with both dates, before an average duration means something
  /** Statuses in use, with their number, in the order of the work. */
  const spread = (states, flow) => [...new Set([...flow, ...states])].map(k => [k, states.filter(s => s === k).length]).filter(x => x[1]);
  const num = x => (Number.isFinite(+x) ? +x : 0);

  /** days: [{ day, items: [{ target, note }], updated_at }]. Without a list for today, what the last one left unfinished is shown. */
  function planOf(days, features, today) {
    const all = [...days].filter(d => d.day <= today).sort((a, b) => (a.day < b.day ? 1 : -1)), find = t => { const [, f, , k] = t.split('/'), x = features.find(y => y.id === f); return x && k ? x.tasks.find(y => y.id === k) : x; };
    const ready = !!all[0] && all[0].day === today, since = t => { let j = 0; while (all[j + 1] && all[j + 1].items.some(x => x.target === t)) j++; return all[j].day; };
    const items = all.length ? all[0].items.map(x => ({ item: find(x.target), note: x.note || '', since: since(x.target) })).filter(x => x.item && (ready || !x.item.done)) : [];
    const past = all.slice(ready ? 1 : 0).map(d => ({ day: d.day, items: d.items.map(x => find(x.target)).filter(Boolean).map(item => ({ item, done: item.done && !!item.finishedAt && item.finishedAt <= d.day })) }));
    return { ready, day: all.length ? all[0].day : '', updatedAt: ready ? all[0].updated_at : '', items, done: items.filter(x => x.item.done).length, past };
  }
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
      const open = OPEN.includes(d.status), isDecision = !!d.decisionRow || !(d.actionRow || d.actionTitle); // an item can be a decision, an action, or both
      return { ...d, open, isDecision, isAction: !!(d.actionRow || d.actionTitle), late: open && isDay(d.dueDate) && d.dueDate < today, today: open && d.dueDate === today };
    });
    const gates = Object.entries(items('gates')).map(([id, g]) => {
      const conditions = list(g.conditions), filled = conditions.filter(c => MET.includes(c.status)).length, all = k => conditions.length > 0 && conditions.every(c => k.includes(c.status));
      // every condition met makes a gate ready; the owner still has to open it
      return { id, ...g, conditions, filled, total: conditions.length, state: all(['franchie']) ? 'franchie' : all(MET) ? 'prete' : conditions.some(c => c.status === 'bloquee') ? 'bloquee' : 'a_remplir', targetDate: conditions.map(c => c.targetDate).filter(Boolean).sort().pop() || '' };
    }).sort((a, b) => a.order - b.order);
    const tests = list(items('tests')), risks = list(items('risks')).map(r => ({ ...r, level: num(r.probability) * num(r.impact) }));
    const history = Object.entries(raw.history || {}).map(([id, d]) => ({ id, ...d })).filter(h => toDate(h.at)).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const updatedAt = [history[0] && history[0].at, meta.updatedAt].filter(Boolean).sort((a, b) => toDate(a) - toDate(b)).pop() || '';

    // lots: the planning unit written on features and tasks. A lot can be used without a record, or recorded without work.
    const units = features.flatMap(f => [f, ...f.tasks]).filter(x => x.lot), plan = items('lots');
    for (const f of features) { const urgent = x => x.priority === 'haute' && !x.done; f.critical = urgent(f) || f.tasks.some(urgent); f.tasks.forEach(t => { t.critical = urgent(t); }); }
    const lots = [...new Set([...list(plan).map(l => l.id), ...units.map(x => x.lot).sort()])].map(id => {
      const work = units.filter(x => x.lot === id), n = k => work.filter(x => x.state === k).length;
      return { ...plan[id], id, title: (plan[id] || {}).title || '', planned: !!plan[id], work, total: work.length, done: n('terminee'), doing: n('en_cours') + n('a_valider'), blocked: n('bloquee'), share: work.length ? n('terminee') / work.length : 0 };
    });
    const rules = list(items('rules')), glossary = list(items('glossary'));
    const spreads = { tasks: spread(units.map(x => x.state), FLOW.tasks), decisions: spread(decisions.filter(d => d.isDecision).map(d => d.status), FLOW.decisions),
      actions: spread(decisions.filter(d => d.isAction).map(d => d.actionStatus || d.status), FLOW.actions), tests: spread(tests.map(t => t.status), FLOW.tests) };
    const topRisks = risks.filter(r => r.status !== 'ferme').sort((a, b) => b.level - a.level || a.order - b.order).slice(0, 5);

    // what blocks: missions first, then blocked features of missions that are not blocked themselves
    const blockers = {};
    const block = (b, holds) => {
      const gate = gates.find(g => (b.by || []).includes(g.id) && g.state !== 'franchie'), key = gate ? gate.id : b.reason;
      (blockers[key] = blockers[key] || { label: gate && gate.state === 'prete' ? `Porte ${gate.id} prête, ouverture à prononcer` : gate ? `Porte ${gate.id} fermée, ${gate.filled} ${gate.filled > 1 ? 'conditions' : 'condition'} sur ${gate.total}` : b.reason, missions: [], features: [], gate })[holds.kind].push(holds.ref);
    };
    missions.filter(m => m.isBlocked).forEach(m => block(m.blocked, { kind: 'missions', ref: m }));
    features.filter(f => f.isBlocked && f.missionRef && !f.missionRef.isBlocked).forEach(f => block(f.blocked, { kind: 'features', ref: f }));

    // consistency signals: they show a gap in the data, they never change it
    const signals = [];
    const signal = (it, text) => { (it.signals = it.signals || []).push(text); signals.push({ item: it, text }); };
    const hasProof = it => (it.proofs || []).length > 0;
    for (const f of features) {
      if (f.done && !f.finishedAt) signal(f, 'Terminé sans date');
      if (f.done && !hasProof(f) && !(f.tasks.length && f.tasks.every(hasProof))) signal(f, 'Terminé sans preuve');
      if (f.done && f.tasks.some(t => !t.done)) signal(f, 'Terminé avec une sous-tâche non terminée');
      if (f.blocked && !f.blocked.reason) signal(f, 'Bloqué sans motif');
      if (!STATUS[f.status]) signal(f, 'Statut inconnu');
      if (!f.missionRef) signal(f, 'Epic inconnu');
      for (const t of f.tasks) {
        if (t.done && !t.finishedAt) signal(t, 'Terminé sans date');
        if (t.done && !hasProof(t)) signal(t, 'Terminé sans preuve');
        if (t.blocked && !t.blocked.reason) signal(t, 'Bloqué sans motif');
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

    lots.forEach(l => { if (!index[l.id]) put(l.id, 'lot', l.title ? `Lot ${l.id} : ${l.title}` : 'Lot ' + l.id, '#l-' + l.id, { item: l }); }); // an item always comes before a lot of the same name

    // departures: what each open item still waits for, and whether its dates agree with what it depends on
    const DECIDED = ['decidee', 'realisee'], started = x => x.status === 'en_cours' || x.status === 'a_valider';
    /** Is this dependency met for x? null when it cannot hold anything: unknown id, or a risk. A lot never waits for x itself. */
    const met = (id, x) => { const t = index[id], it = t && t.item; if (!t || t.kind === 'risk') return null; return t.kind === 'lot' ? it.total > 0 && it.work.every(w => w.done || w === x) : t.kind === 'gate' ? it.state === 'franchie' : t.kind === 'decision' ? DECIDED.includes(it.status) : t.kind === 'test' ? it.status === 'reussi' : it.done; };
    const endOf = t => [t.item.targetEnd, t.item.dueDate, t.item.targetDate, t.item.plannedEnd].find(isDay) || '';
    const depart = (x, inherited) => {
      const own = (x.deps || []).filter(id => met(id, x) !== null), by = (x.isBlocked && x.blocked.by || []).filter(id => met(id, x) !== null), from = own.length ? { known: true, waits: own.filter(id => !met(id, x)) } : inherited;
      x.waits = [...new Set([...from.waits, ...by.filter(id => !met(id, x))])];
      x.known = from.known || by.length > 0;
      x.unlocked = x.isBlocked && by.length > 0 && !x.waits.length; // every named cause is gone, the block is still written
      x.flow = x.done ? '' : started(x) && !x.isBlocked ? 'en_cours' : x.isBlocked || x.waits.length ? 'attend' : x.known ? 'possible' : 'a_preciser';
      const day = x.targetStart || x.targetEnd; x.clashes = [];
      if (x.done) return;
      if (isDay(x.targetStart) && isDay(x.targetEnd) && x.targetStart > x.targetEnd) x.clashes.push({ kind: 'order' });
      for (const id of x.waits) { const end = endOf(index[id]); if (isDay(day) && end > day) x.clashes.push({ kind: 'dep', id, day: end }); }
    };
    for (const f of features) {
      const m = f.missionRef || {}, held = m.isBlocked ? (m.blocked.by || []) : [], before = [...(m.deps || []), ...held].filter(id => met(id, f) !== null);
      depart(f, { known: before.length > 0, waits: before.filter(id => !met(id, f)) });
      if (m.isBlocked && !started(f) && !f.done && !f.waits.length) f.flow = 'attend'; // the mission is blocked, even when nothing says by what
      if (!f.done && isDay(f.targetEnd) && isDay(m.targetEnd) && f.targetEnd > m.targetEnd) f.clashes.push({ kind: 'mission', day: m.targetEnd });
      // a task that names its own dependencies follows them; only a block, or what the feature itself waits for, holds it anyway
      const firm = f.isBlocked || (m.isBlocked && !started(f)) || (f.deps || []).some(id => met(id, f) === false);
      for (const t of f.tasks) { depart(t, { known: started(f) || f.known, waits: started(f) ? [] : f.waits }); if (firm && !started(f) && t.flow === 'possible') { t.flow = 'attend'; t.waits = f.waits; } }
    }
    // how many open items wait for this one, by its name or because it is all that is left of a lot
    const works = features.flatMap(f => [f, ...f.tasks]), openWorks = works.filter(x => !x.done);
    for (const x of openWorks) x.awaited = openWorks.filter(w => w !== x && w.waits.some(id => { const t = index[id]; return t.item === x || (t.kind === 'lot' && t.item.work.every(y => y.done || y === x)); })).length;

    // this week: today and the six days after it
    const last = addDays(today, 6), dated = [];
    const put_ = (day, t, title, sub, href, st) => { if (isDay(day) && day <= last) dated.push({ day, type: t, title, sub, href, state: st, late: day < today }); };
    for (const x of openWorks) put_(x.targetEnd, x.feature ? 'Sous-tâche' : 'Story', x.title, x.feature ? x.feature.title : '', '#f-' + (x.feature || x).id, x.state);
    for (const m of missions) if (!m.done) put_(m.targetEnd, 'Epic', m.title, `${m.doneCount} sur ${m.total}`, '#mission-' + m.order, m.state);
    for (const d of decisions) if (d.open) put_(d.dueDate, d.isDecision ? 'Décision' : 'Action', d.actionTitle || d.title, d.id, '#d-' + d.id, d.status);
    for (const g of gates) for (const day of new Set(g.conditions.filter(c => !MET.includes(c.status)).map(c => c.targetDate))) { const n = g.conditions.filter(c => !MET.includes(c.status) && c.targetDate === day).length; put_(day, 'Porte', g.title, `${g.id}, ${n} ${n > 1 ? 'conditions' : 'condition'} à remplir`, '#g-' + g.id, g.state); }
    for (const m of meta.milestones || []) if (!m.done) put_(m.date, 'Objectif', m.label, '', '#gantt', '');
    dated.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    const week = { from: today, to: last, late: dated.filter(x => x.late), due: dated.filter(x => !x.late), doing: openWorks.filter(x => x.flow === 'en_cours'),
      possible: openWorks.filter(x => x.flow === 'possible').sort((a, b) => b.awaited - a.awaited || (b.priority === 'haute') - (a.priority === 'haute')), check: openWorks.filter(x => x.unlocked || x.clashes.length) };

    // pace: what was finished each week, from Monday. A feature with tasks is counted through its tasks, never twice.
    const ended = features.flatMap(f => (f.tasks.length ? f.tasks : [f])).filter(x => x.done && isDay(x.finishedAt) && x.finishedAt <= today), monday = d => addDays(d, -((toDate(d).getDay() + 6) % 7)), firstEnd = ended.map(x => x.finishedAt).sort()[0], weeks = [];
    if (firstEnd) for (let a = monday(today); a >= monday(firstEnd) && weeks.length < 8; a = addDays(a, -7)) weeks.unshift({ from: a, to: addDays(a, 6), done: ended.filter(x => monday(x.finishedAt) === a).length, now: a === monday(today) });
    const whole = weeks.filter(w => !w.now), timed = ended.filter(x => isDay(x.startedAt) && x.startedAt <= x.finishedAt), mean = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
    const pace = { weeks, whole: whole.length, perWeek: mean(whole.map(w => w.done)), timed: timed.length, days: timed.length >= ENOUGH ? mean(timed.map(x => daysBetween(x.startedAt, x.finishedAt) + 1)) : null };

    // the list of the day, given to the owner only. An item is a link to a feature or a task: nothing is counted twice.
    const daily = raw.days ? planOf(raw.days, features, today) : null;

    // reverse links
    const usedBy = {}; const use = (from, to) => { (usedBy[to] = usedBy[to] || []).includes(from) || usedBy[to].push(from); };
    for (const f of features) for (const it of [f, ...f.tasks]) { (it.deps || []).forEach(x => use(it.id, x)); (it.testIds || []).forEach(x => use(it.id, x)); ((it.blocked || {}).by || []).forEach(x => use(it.id, x)); }
    for (const d of decisions) (d.unlockIds || []).forEach(x => use(d.id, x));
    for (const r of risks) (r.links || []).forEach(x => use(r.id, x));

    return { today, meta, missions, features, decisions, gates, tests, risks, history, totals, lots, units, rules, glossary, spreads, topRisks, percent, points, size, current, curve, blockers: Object.values(blockers), week, daily, pace, signals, index, usedBy, updatedAt };
  }

  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").toLowerCase();
  // ---------- codes and acronyms: each word of the glossary is a code (AR-01, API) or the shape of a family (AR-#, SFS-@-#)
  const safe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), shape = w => w.code || w.id, isFamily = w => /[#@]/.test(shape(w));
  const pattern = w => safe(shape(w)).replace(/#/g, '\\d+').replace(/@/g, '[A-Z][A-Z0-9]*');
  const CODE = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9-]+$/; // an id written like a code, not a word such as "catalogue"
  function codes(P) {
    if (P.codes) return P.codes;
    const families = P.glossary.filter(isFamily).map(w => ({ w, re: new RegExp(`^${pattern(w)}$`) })).sort((a, b) => /@/.test(shape(a.w)) - /@/.test(shape(b.w)) || shape(b.w).length - shape(a.w).length);
    const exact = Object.fromEntries(P.glossary.filter(w => !isFamily(w)).map(w => [shape(w), w]));
    // in a text, the longest wins; a code is never a part of a longer one. "TT-I*" names a whole family
    const any = [...new Set([...Object.keys(exact), ...(P.glossary.length ? Object.keys(P.index).filter(id => CODE.test(id)) : [])])].map(safe).concat(families.map(f => pattern(f.w).replace(/\\d\+$/, '(?:\\d+|\\*)'))).sort((a, b) => b.length - a.length);
    let find = null; if (any.length) try { find = new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${any.join('|')})(?![\\p{L}\\p{N}_])(?!-[\\p{L}\\p{N}])(?!\\.\\d)`, 'gu'); } catch (e) { /* a browser from before 2023: the page of the codes still explains them */ }
    return (P.codes = { families, exact, find });
  }
  /** What a code means: its own explanation first, then the one of its family; the item of the project gives its title and its page. */
  function explain(P, code) {
    const { families, exact } = codes(P), own = exact[code], family = (families.find(f => f.re.test(code.replace(/\*$/, '1'))) || {}).w, there = P.index[code], word = own || family;
    if (!word && !(there && CODE.test(code))) return null;
    const it = there && there.item, titled = there && !(there.kind === 'lot' && !it.title);
    return { code, kind: family && (own || titled) ? family.title : '', title: titled ? (['lot', 'gate', 'decision'].includes(there.kind) ? it.title : there.title) : word ? word.title : there.title,
      text: own ? own.text : [it && it.summary && it.summary.replace(/([^.!?…])$/, '$1.'), family && family.text].filter(Boolean).join(' '), context: (word || {}).context || '', href: there ? there.href : '', state: there ? there.state : '' };
  }

  /** Search everywhere: every word must be found; an exact id, then a title, come first. */
  function search(P, q) {
    const words = fold(q).split(/\s+/).filter(Boolean); if (!words.length) return [];
    if (!P.docs) {
      const doc = (kind, icon, id, title, sub, href, state, ...more) => ({ kind, icon, title, sub, href, state, id: fold(id), t: fold(title), all: fold([id, title, sub, ...more].join(' ')) });
      const M = f => (f.missionRef ? `Epic ${f.missionRef.order}` : '');
      const said = x => (x.comments || []).map(c => c.text).join(' ');
      const body = f => [f.description, f.summary, f.notes, f.lot, f.sourceId, f.originalTitle, f.acceptance, f.references, (f.proofs || []).map(p => `${p.type} ${p.ref} ${p.note || ''}`).join(' '), said(f)].join(' ');
      P.docs = [
        ...P.missions.map(m => doc('Epics et Stories', 'road', 'epic ' + m.order, m.title, `Epic ${m.order}`, '#mission-' + m.order, m.state, m.objective, m.short, said(m), 'mission')),
        ...P.features.flatMap(f => [doc('Epics et Stories', 'list', f.id, f.title, [M(f), f.sourceId].filter(Boolean).join(', '), '#f-' + f.id, f.state, body(f)),
          ...f.tasks.map(t => doc('Sous-tâches', 'list', t.id, t.title, [f.title, t.sourceId].filter(Boolean).join(', '), '#f-' + f.id, t.state, body(t)))]),
        ...P.decisions.map(d => doc('Décisions et actions', 'dec', d.id, d.actionTitle || d.title, d.id, '#d-' + d.id, d.status, d.title, d.notes, d.actionDescription, d.actionNotes, d.lots, d.unlocks, said(d))),
        ...P.gates.flatMap(g => [doc('Portes', 'gate', g.id, `${g.id} : ${g.title}`, `${g.filled} sur ${g.total} remplies`, '#g-' + g.id, g.state, 'porte'), ...g.conditions.map(c => doc('Portes', 'gate', c.id, c.title, `Condition de ${g.id}`, '#g-' + g.id, c.status, c.expectedProof, c.notes, said(c)))]),
        ...P.tests.map(t => doc('Tests', 'test', t.id, t.title, `${t.id}, ${t.level}`, '#t-' + t.id, t.status, t.criteria, t.proof, t.notes, t.lots, said(t))),
        ...P.risks.map(r => doc('Risques', 'risk', r.id, r.title, `${r.id}, niveau ${r.level}`, '#r-' + r.id, '', r.mitigation, r.notes, said(r))),
        ...P.lots.map(l => doc('Lots', 'lot', 'lot ' + l.id, `Lot ${l.id}${l.title ? ' : ' + l.title : ''}`, `${l.done} sur ${l.total} terminés`, '#l-' + l.id, '', l.notes, said(l))),
        ...P.glossary.map(w => doc('Codes et acronymes', 'code', w.example || shape(w), `${w.example || shape(w)} : ${w.title}`, isFamily(w) ? 'Famille de codes' : 'Code ou acronyme', '#c-' + w.id, '', w.text, w.context)),
        ...P.rules.map(r => doc('Règles du projet', 'rules', r.id, r.title, 'Règle', '#regles', '', r.text)),
        ...P.history.map(h => doc('Activité', 'hist', '', h.text, KINDS[h.kind] || '', h.item && P.index[h.item] ? '#f-' + h.item : '#historique', '', h.at)),
      ];
    }
    const whole = words.join(' ');
    return P.docs.map((d, i) => {
      if (!words.every(w => d.all.includes(w))) return null;
      const s = d.id === whole ? 100 : d.t.startsWith(whole) ? 60 : d.t.includes(whole) ? 50 : words.every(w => d.t.includes(w)) ? 40 : words.every(w => d.id.includes(w)) ? 30 : 10;
      return { d, s, i };
    }).filter(Boolean).sort((a, b) => b.s - a.s || a.i - b.i).map(x => x.d);
  }

  const MODEL = { ENOUGH, STATUS, FLOW, KINDS, PRIORITY, build, search, codes, explain, shape, isFamily, fold, isoDay, isDay, toDate, addDays, daysBetween };
  if (typeof module !== 'undefined' && module.exports) module.exports = MODEL; else root.MODEL = MODEL;
})(typeof window === 'undefined' ? globalThis : window);
