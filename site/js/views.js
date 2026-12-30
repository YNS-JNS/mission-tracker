// Mission Tracker, views: each function turns the project P into HTML. Every value goes through h`` and is escaped.
(function () {
  'use strict';
  const { ENOUGH, STATUS, FLOW, KINDS, PRIORITY, toDate, isDay, isoDay, addDays, daysBetween, fold, explain, shape, isFamily } = window.MODEL;

  // ---------- safe HTML
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const out = v => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : esc(v);
  const h = (s, ...v) => new Raw(s.reduce((a, x, i) => a + x + (i < v.length ? out(v[i]) : ''), ''));

  // ---------- words and dates
  const fmt = (s, o) => { const d = toDate(s); if (!d) return ''; const t = new Intl.DateTimeFormat('fr-FR', o).format(d); return o.day && d.getDate() === 1 ? t.replace(/(^|\s)1(?=\s)/, '$11er') : t; };
  const short = s => fmt(s, { day: 'numeric', month: 'short' }), long = s => fmt(s, { day: 'numeric', month: 'long', year: 'numeric' });
  const time = s => fmt(s, { hour: '2-digit', minute: '2-digit' }), stamp = s => (s ? `${short(s)}, ${time(s)}` : '');
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const n = (x, one, many) => `${x} ${x > 1 ? many || one + 's' : one}`;
  const dayWord = (s, P) => (s === P.today ? 'Aujourd’hui' : short(s));
  const range = (a, b) => { if (!a) return b ? `Avant le ${short(b)}` : ''; if (!b || a === b) return short(a); const A = toDate(a), B = toDate(b); return A.getMonth() === B.getMonth() && A.getFullYear() === B.getFullYear() ? `${A.getDate() === 1 ? '1er' : A.getDate()} au ${short(b)}` : `${short(a)} au ${short(b)}`; };
  const dash = s => (s === '—' ? '' : s || '');

  // ---------- small pieces
  const ic = (k, s = 18) => new Raw(`<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="${window.ICONS[k]}"/></svg>`);
  const TONE = { todo: '--status-todo', doing: '--status-doing', review: '--status-review', done: '--status-done', blocked: '--status-blocked' };
  const glyph = (k, s = 14) => {
    const [, tone, f] = STATUS[k] || STATUS.a_faire, c = `var(${TONE[tone]})`;
    const i = ['', `<circle cx="8" cy="8" r="2" fill="${c}"/>`, `<path d="M8 4a4 4 0 0 1 0 8z" fill="${c}"/>`, `<path d="M8 8V4a4 4 0 1 1-4 4z" fill="${c}"/>`, '<path d="M5 8.2l2.1 2.1L11.2 6" fill="none" stroke="var(--surface)" stroke-width="1.7"/>', '<path d="M4.8 8h6.4" stroke="var(--surface)" stroke-width="2"/>'][f];
    return new Raw(`<svg width="${s}" height="${s}" viewBox="0 0 16 16" aria-hidden="true" style="flex:none"><circle cx="8" cy="8" r="6.7" fill="${f > 3 ? c : 'none'}" stroke="${c}" stroke-width="1.6"/>${i}</svg>`);
  };
  const status = (k, text) => { const s = STATUS[k] || [k || 'Inconnu', 'todo']; return h`<span class="mt-status" data-tone="${s[1]}">${glyph(k)}${text || s[0]}</span>`; };
  const tag = x => x && h`<span class="mt-tag">${x}</span>`;
  const bar = (a, b, w = 84) => h`<span class="mt-progress" role="img" aria-label="${a} sur ${b}" style="--done:${b ? Math.round(a / b * 100) : 0}%;width:${w}px"></span>`;
  const btn = (text, act, icon, main) => h`<button type="button" class="mt-button" data-act="${act}"${main ? new Raw(' data-main') : ''}>${icon ? ic(icon, 17) : ''}${text}</button>`;
  const head = (title, sub, ...actions) => h`<div class="head"><div><h1>${title}</h1><p>${sub}</p></div>${actions}</div>`;
  const panel = (title, body, more) => h`<section class="mt-panel"><header><h2>${title}</h2>${more || ''}</header>${body}</section>`;
  const more = (text, href) => h`<a class="mt-meta" style="color:var(--ink)" href="${href}">${text}</a>`;
  const row = (title, sub, right, href, lead) => h`<div class="mt-row">${lead ? h`<span class="g">${lead}</span>` : ''}<div class="f">${href ? h`<a class="t" href="${href}">${title}</a>` : h`<span class="mt-title">${title}</span>`}${sub ? h`<span class="mt-meta">${sub}</span>` : ''}</div>${right ? h`<span class="g">${right}</span>` : ''}</div>`;
  const late = x => h`<span class="mt-late">${x}</span>`;
  const seg = (on, name, opts) => h`<div class="mt-segmented" role="group">${opts.map(([k, l]) => h`<button type="button" data-set="${name}" data-value="${k}" aria-pressed="${String(k === on)}">${l}</button>`)}</div>`;
  const tabs = (on, name, opts) => h`<div class="mt-tabs">${opts.map(([k, l, c]) => h`<a href="#" role="button" data-set="${name}" data-value="${k}"${k === on ? new Raw(' aria-current="true"') : ''}>${l}${c == null ? '' : ' ' + c}</a>`)}</div>`;
  const select = (id, label, val, opts) => h`<label class="sr" for="${id}">${label}</label><select id="${id}" data-filter="${id}">${opts.map(([k, l]) => h`<option value="${k}"${k === val ? new Raw(' selected') : ''}>${l}</option>`)}</select>`;
  /** With `sort`, each column that has a key becomes a button. `sort` comes from sorter(). */
  const table = (cols, rows, cls = '', sort) => h`<div class="scroll"><table class="mt-table ${cls}"><thead><tr>${cols.map((c, i) => sort && sort.keys[i] ? h`<th scope="col" aria-sort="${sort.col !== i ? 'none' : sort.down ? 'descending' : 'ascending'}"><button type="button" class="th" id="sort-${sort.page}-${i}" data-act="sort" data-value="${sort.page}:${i}">${c}${sort.col === i ? new Raw(`<span aria-hidden="true" class="${sort.down ? 'dn' : 'up'}"></span>`) : ''}</button></th>` : h`<th scope="col">${c}</th>`)}</tr></thead><tbody>${rows.map(r => h`<tr>${r.map((c, i) => i === 0 ? h`<th scope="row">${c}</th>` : h`<td data-l="${cols[i]}">${c}</td>`)}</tr>`)}</tbody></table></div>`;
  const rank = k => Object.keys(STATUS).indexOf(k);
  /** Order chosen by the reader for the table of one page. Empty cells stay at the end, whatever the direction. */
  function sorter(S, page, keys) {
    const { col, down } = (S.sort || {})[page] || {}, key = keys[col], none = v => v == null || v === '';
    const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' }));
    return { page, keys, col, down, rows: list => (key ? list.map((x, i) => [x, key(x), i]).sort(([, a, i], [, b, j]) => none(a) || none(b) ? none(a) - none(b) || i - j : (down ? cmp(b, a) : cmp(a, b)) || i - j).map(x => x[0]) : list) };
  }
  const empty = (title, text, act) => h`<div class="mt-panel mt-state">${ic('search', 26)}<strong>${title}</strong><span class="muted">${text}</span>${act || ''}</div>`;
  const signal = it => it.signals && h`<span class="mt-late" style="white-space:normal">${it.signals.join(', ')}</span>`;

  /** Text of the project: line breaks kept, known ids become links. */
  const ID = /\b(?:TT-[A-Z]\d+|M-EE-\d|I18N-E1|LNG-E1|PREP-G3|G0-DOC|(?:DCV|DV2|HEB|SEC|CI|UI|WA)-E\d+|L\d-(?:[EB]\d+|\d\d)(?:-B)?|L\d(?![\w-])|M-EE(?![\w-])|(?:TD|AR|TA|TS|PR|DEP|Q|R|T)-\d+|G[0-4])\b/g;
  const linked = (P, s, self) => { let last = 0; const parts = []; String(s || '').replace(ID, (x, i) => { const t = P.index[x]; if (t && x !== self) { parts.push(s.slice(last, i), h`<a href="${t.href}" title="${t.title}">${x}</a>`); last = i + x.length; } return x; }); parts.push(String(s || '').slice(last)); return parts; };
  const text = (P, s, self) => (dash(s) ? h`<p class="txt">${linked(P, s, self)}</p>` : '');
  const kv = pairs => h`<dl class="kv">${pairs.filter(p => p && p[1] && out(p[1]) !== '').map(([k, v]) => h`<dt>${k}</dt><dd>${v}</dd>`)}</dl>`;
  const refs = (P, ids) => (ids || []).map(x => P.index[x]).filter(Boolean).map((t, i) => h`${i ? new Raw('<br>') : ''}<a href="${t.href}">${t.kind === 'feature' || t.kind === 'task' || t.kind === 'gate' || t.kind === 'mission' ? t.title : `${t.kind === 'lot' ? t.title : `${t.id} : ${t.title}`}`}</a>`);
  const mark = x => x.critical && h`<span class="crit" title="${x.priority === 'haute' ? 'Priorité haute' : 'Contient une sous-tâche de priorité haute'}">${ic('flag', 14)}<span class="sr">${x.priority === 'haute' ? 'Priorité haute' : 'Contient une sous-tâche de priorité haute'}</span></span>`;
  const repo = P => (/^https:\/\//.test(P.meta.repoUrl || '') ? P.meta.repoUrl : '');
  const proofName = p => p.type === 'pr' ? `PR ${p.ref}` : p.type === 'commit' ? `Commit ${String(p.ref).slice(0, 7)}` : p.type === 'test' ? `Test ${p.ref}` : String(p.ref || '');
  const proofs = (P, list) => h`<div class="proofs">${list.map(p => {
    const href = p.type === 'pr' && repo(P) && /^\d+$/.test(p.ref) ? `${repo(P)}/pull/${p.ref}` : p.type === 'commit' && repo(P) && /^[0-9a-f]{7,40}$/.test(p.ref) ? `${repo(P)}/commit/${p.ref}` : P.index[p.ref] ? P.index[p.ref].href : '';
    const body = h`<span class="row">${glyph(p.done ? 'terminee' : 'a_valider')}<span class="mt-title">${proofName(p)}</span></span><span class="mt-meta">${[p.of, p.date && long(p.date), p.note].filter(Boolean).join(', ')}</span>`;
    return href ? h`<a href="${href}"${href[0] === '#' ? '' : new Raw(' target="_blank" rel="noopener"')}>${body}</a>` : h`<div>${body}</div>`;
  })}</div>`;
  const proofsShort = it => { const all = [...(it.proofs || []), ...(it.tasks || []).flatMap(t => t.proofs || [])], prs = [...new Set(all.filter(p => p.type === 'pr').map(p => p.ref))]; if (prs.length) return `PR ${prs.length > 1 ? prs.slice(0, -1).join(', ') + ' et ' + prs[prs.length - 1] : prs[0]}`; const c = all.find(p => p.type === 'commit'); return c ? proofName(c) : all.length ? 'Validation' : ''; };

  // ---------- dates of an item
  const featureDate = (f, P) => f.done ? short(f.finishedAt) : f.targetEnd ? (f.late ? late(`Prévue le ${short(f.targetEnd)}`) : f.targetStart ? range(f.targetStart, f.targetEnd) : `Avant le ${short(f.targetEnd)}`) : 'À planifier';
  const missionDate = m => m.done ? range(m.realStart, m.realEnd) : m.targetEnd ? (m.late ? late(`Prévue le ${short(m.targetEnd)}`) : m.realStart || m.targetStart ? range(m.realStart || m.targetStart, m.targetEnd) : `Avant le ${short(m.targetEnd)}`) : 'À planifier';

  const missionLine = P => h`<ul class="mt-line" aria-label="Les Epics, du premier au dernier">${P.missions.map(m => { const st = m.done ? 'done' : m.isBlocked ? 'blocked' : m === P.current ? 'doing' : ''; const l = `Epic ${m.order} : ${m.title}, ${STATUS[m.state][0].toLowerCase()}, ${m.doneCount} sur ${m.total}`; return h`<li style="--size:${m.size}" data-state="${st}"><a href="#mission-${m.order}" title="${l}" aria-label="${l}"><i style="--done:${Math.round(m.share * 100)}%"></i>${m.order}</a></li>`; })}</ul>`;

  // ---------- departures: can this work start, and what does it wait for
  const named = (P, id) => { const t = P.index[id]; return h`<a href="${t.href}" title="${t.title}">${t.kind === 'lot' ? 'lot ' + id : t.kind === 'gate' ? 'porte ' + id : t.kind === 'mission' ? 'Epic ' + t.item.order : t.kind === 'feature' || t.kind === 'task' ? t.title : id}</a>`; };
  const waitsFor = (P, x) => (x.waits.length ? x.waits.map((id, i) => [i ? ', ' : '', named(P, id)]) : 'le déblocage de l’Epic');
  const awaited = x => (x.awaited ? `, attendu par ${n(x.awaited, 'ticket')}` : '');
  const departure = (P, x) => ({ possible: () => h`<strong style="font-weight:500">Possible maintenant</strong>${awaited(x)}`, attend: () => h`Attend : ${waitsFor(P, x)}`, en_cours: () => x.waits.length > 0 && h`attend encore ${waitsFor(P, x)}`, a_preciser: () => 'Dépendances à préciser' }[x.flow] || (() => ''))();
  const clash = (P, c) => (c.kind === 'order' ? 'Le début prévu est après la fin prévue.' : c.kind === 'mission' ? `La fin prévue dépasse celle de l’Epic, le ${long(c.day)}.` : h`La date prévue tombe avant la fin de ce qu’elle attend : ${named(P, c.id)}, le ${long(c.day)}.`);
  const toCheck = (P, x) => [x.unlocked && 'Le blocage indiqué est levé : il reste à confirmer la reprise.', ...x.clashes.map(c => clash(P, c))].filter(Boolean);

  // ---------- dated comments, the latest first
  const commentList = (P, x) => (x.comments || []).slice().reverse().map(c => h`<div class="cmt"><span class="mt-meta">${stamp(c.at)}</span>${text(P, c.text, x.id)}</div>`);
  const comments = (P, x) => ((x.comments || []).length ? h`<section><div class="row"><h2>Commentaires</h2><span class="mt-meta">${x.comments.length}</span></div>${commentList(P, x)}</section>` : '');

  // ---------- record of changes, asked from the database when someone opens it
  const FIELD = { title: 'Titre', status: 'Statut', priority: 'Priorité', summary: 'Résumé', description: 'Description', acceptance: 'Critère d’acceptation', notes: 'Notes', startedAt: 'Date de début', finishedAt: 'Terminé le', targetStart: 'Début prévu', targetEnd: 'Échéance', targetSource: 'Source de la date', blocked: 'Motif du blocage', deps: 'Est bloqué par', testIds: 'Tests', lot: 'Lot', lots: 'Lots', ownerRole: 'Responsable', references: 'Références', proofs: 'Preuves', reopened: 'Réouverture', comments: 'Commentaire', sheetGap: 'Écart avec le classeur', mission: 'Epic',
    short: 'Nom court', size: 'Taille', objective: 'Objectif', waiting: 'En attente de', remaining: 'Reste ouvert', dueDate: 'Échéance', dueText: 'Échéance', decidedAt: 'Décidée le', unlocks: 'Débloque', unlockIds: 'Débloque', gateIds: 'Portes', gateText: 'Portes', actionTitle: 'Action', actionStatus: 'Statut de l’action', actionDescription: 'Description de l’action', actionNotes: 'Suivi', actionDoneAt: 'Réalisée le',
    targetDate: 'Date cible', actualDate: 'Remplie le', expectedProof: 'Preuve attendue', links: 'Liens', level: 'Niveau', criteria: 'Critère', implementedAt: 'Écrit le', executedAt: 'Exécuté le', result: 'Résultat', proof: 'Preuve', probability: 'Probabilité', impact: 'Impact', mitigation: 'Mesure prévue', plannedStart: 'Début prévu', plannedEnd: 'Fin prévue', plannedText: 'Période prévue', text: 'Texte' };
  const HIDDEN = ['order', 'originalRow', 'decisionRow', 'actionRow', 'sourceId'];
  const word = (k, v) => v == null || v === '' ? '' : /^(status|actionStatus)$/.test(k) ? (STATUS[v] || [v])[0] : k === 'priority' ? PRIORITY[v] || v : k === 'targetSource' ? (v === 'estimation' ? 'Estimation' : 'Planning d’origine') : isDay(v) ? long(v) : k === 'blocked' ? v.reason || 'Sans motif' : Array.isArray(v) ? v.map(x => (x && typeof x === 'object' ? (x.reason ? `${x.reason} (${long(x.at)})` : x.text ? x.text : proofName(x)) : x)).join(', ') : typeof v === 'object' ? 'Modifié' : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : String(v);
  function changed(k, { from, to }) {
    const list = Array.isArray(from) || Array.isArray(to), has = (l, x) => (l || []).some(y => JSON.stringify(y) === JSON.stringify(x));
    if (list) { const plus = (to || []).filter(x => !has(from, x)), minus = (from || []).filter(x => !has(to, x)); return [plus.length > 0 && h`Ajout : ${word(k, plus)}`, plus.length > 0 && minus.length > 0 && new Raw('<br>'), minus.length > 0 && h`Retrait : ${word(k, minus)}`]; }
    const a = word(k, from), b = word(k, to); if (!a) return b; if (!b) return h`<span class="muted">Retiré. Avant : ${a}</span>`;
    return h`${b}<br><span class="muted">Avant : ${a}</span>`;
  }
  const journal = target => h`<section><h2>Historique</h2><details class="orig" data-changes="${target}"><summary>Voir ce qui a changé</summary><div class="orig-body muted">Chargement…</div></details></section>`;
  function changes(P, { changes: L, more: cut }) {
    if (!L.length) return h`<p class="muted">Aucune modification enregistrée. L’historique existe depuis la mise en service de la base.</p>`;
    const seen = L.map(c => [c, Object.entries(c.fields || {}).filter(([k]) => !HIDDEN.includes(k))]).filter(([c, f]) => c.kind !== 'changed' || f.length);
    return h`<div>${seen.map(([c, f]) => h`<div class="chg"><span class="mt-meta">${stamp(c.at)}</span><div>${c.title ? h`<span class="mt-title">${c.title}</span>` : ''}${c.kind === 'added' ? h`<p>${c.part ? 'Ajout' : 'Enregistrement dans Mission Tracker'}</p>` : c.kind === 'removed' ? h`<p>Retrait</p>` : h`<dl class="kv">${f.map(([k, v]) => h`<dt>${FIELD[k] || k}</dt><dd class="txt">${changed(k, v)}</dd>`)}</dl>`}</div></div>`)}</div>${cut ? h`<p class="mt-meta">Seules les 100 modifications les plus récentes sont affichées.</p>` : ''}`;
  }

  // ---------- this week
  function week(P) {
    const W = P.week, where = x => (x.feature ? x.feature.title : `Epic ${x.missionRef ? x.missionRef.order : ''}`), href = x => '#f-' + (x.feature || x).id;
    const due = L => L.map(d => row(d.title, [d.type, d.sub].filter(Boolean).join(', '), h`<span class="row">${d.state ? h`<span class="hide-s">${status(d.state)}</span>` : ''}${d.late ? late(short(d.day)) : h`<span class="mt-meta">${dayWord(d.day, P)}</span>`}</span>`, d.href));
    const none = t => h`<p class="muted" style="padding-bottom:10px">${t}</p>`, count = L => h`<span class="mt-meta">${L.length}</span>`;
    return [head('Cette semaine', `Du ${long(W.from)} au ${long(W.to)}`),
      h`<div class="two"><div class="col">
        ${panel('En retard', W.late.length ? due(W.late) : none('Aucun retard.'), count(W.late))}
        ${panel('À faire d’ici sept jours', W.due.length ? due(W.due) : none('Aucune échéance dans les sept jours.'), count(W.due))}</div><div class="col">
        ${W.check.length ? panel('À vérifier', W.check.map(x => row(x.title, toCheck(P, x).map((t, i) => [i ? ' ' : '', t]), '', href(x))), count(W.check)) : ''}
        ${panel('En cours', W.doing.length ? W.doing.map(x => row(x.title, [where(x), x.waits.length ? [', ', departure(P, x)] : ''], status(x.state), href(x))) : none('Aucun ticket en cours.'), count(W.doing))}
        ${panel('Possible maintenant', W.possible.length ? W.possible.map(x => row([x.title, mark(x)], where(x) + awaited(x), status(x.state), href(x))) : none('Aucun ticket ne peut commencer tout de suite.'), count(W.possible))}</div></div>`,
      h`<p class="mt-meta">Un ticket est « possible » quand tout ce qui le bloquait est terminé.</p>`];
  }

  // ---------- list of the day, owner only
  function day(P) {
    const D = P.daily, top = sub => head('Aujourd’hui', [cap(fmt(P.today, { weekday: 'long', day: 'numeric', month: 'long' })), '. Cette page est visible par vous seul.', sub]);
    if (!D) return [top(), h`<div class="note" role="alert">${ic('risk')}<span>La liste ne se charge pas. Le projet n’est pas touché. Rechargez la page dans un instant.</span></div>`];
    const where = x => (x.feature ? x.feature.title : `Epic ${x.missionRef ? x.missionRef.order : ''}`);
    const line = ({ item: x, note, since }) => row([x.title, mark(x)], [where(x), note && [new Raw('<br>'), note], x.isBlocked && [new Raw('<br>'), 'Bloqué : ', linked(P, x.blocked.reason)], !x.done && since < P.today && [new Raw('<br>'), late(`Reporté, prévu depuis le ${short(since)}`)]], status(x.state), '#f-' + (x.feature || x).id);
    const none = t => h`<p class="muted" style="padding-bottom:10px">${t}</p>`, count = (a, b) => h`<span class="mt-meta">${a} sur ${b} ${b > 1 ? 'terminés' : 'terminé'}</span>`;
    const running = x => ['en_cours', 'a_valider'].includes(x.item.status), now = D.items.filter(running), rest = D.items.filter(x => !running(x)), done = rest.filter(x => x.item.done).length;
    return [top(D.updatedAt && ` Mise à jour à ${time(D.updatedAt)}.`),
      !D.ready ? panel(D.items.length ? `Non terminé le ${short(D.day)}` : 'À terminer aujourd’hui', [none('La liste d’aujourd’hui n’est pas encore préparée.'), D.items.map(line)])
        : [panel('En cours', now.length ? now.map(line) : none('Aucun travail de la liste n’est en cours.')),
          panel('À terminer aujourd’hui', rest.length ? rest.map(line) : none(now.length ? 'Rien d’autre n’est prévu aujourd’hui.' : 'Rien n’est prévu aujourd’hui.'), rest.length ? count(done, rest.length) : '')],
      D.past.length ? panel('Jours précédents', D.past.map(d => row(cap(fmt(d.day, { weekday: 'long', day: 'numeric', month: 'long' })), d.items.map((x, i) => [i ? ', ' : '', h`<a href="#f-${(x.item.feature || x.item).id}">${x.item.title}</a>`]), count(d.items.filter(x => x.done).length, d.items.length)))) : '',
      h`<p class="mt-meta">Chaque ligne renvoie à un ticket du projet. L’avancement général change seulement quand ce ticket est terminé.</p>`];
  }

  // ---------- dashboard
  function curve(P) { // drawn at its real width, so that the labels keep their size
    const W = Math.max(240, innerWidth > 1000 ? Math.min(650, Math.round((Math.min(1500, innerWidth - 224) - 78) * .6 - 36)) : innerWidth > 760 ? Math.round((innerWidth - 66) * .6 - 36) : innerWidth - 70), E = W - 60;
    const c = P.curve; if (!c.length) return h`<p class="muted">La courbe commence à la première Story terminée.</p>`;
    const a = addDays(c[0].day, -1), days = Math.max(1, daysBetween(a, P.today)), X = d => 40 + daysBetween(a, d) / days * (E - 40), Y = v => 120 - v; let p = `M40 120`;
    for (const x of c) p += `H${X(x.day).toFixed(1)}V${Y(x.value).toFixed(1)}`; p += `H${E}`;
    const mid = addDays(a, Math.round(days / 2)), t = (x, y, s, k = 'middle', b) => `<text x="${x}" y="${y}" text-anchor="${k}" fill="var(--ink${b ? '' : '-muted'})"${b ? ' font-weight="600"' : ''}>${esc(s)}</text>`;
    return new Raw(`<svg viewBox="0 0 ${W} 146" width="100%" role="img" aria-label="Avancement du ${esc(short(a))} au ${esc(short(P.today))} : de 0 à ${P.percent} %" style="display:block"><path d="M40 20H${E}M40 70H${E}" stroke="var(--line)" stroke-dasharray="3 5"/><path d="${p}V120Z" fill="var(--soft)"/><path d="M40 120H${E}" stroke="var(--line)"/><path d="${p}" fill="none" stroke="var(--ink)" stroke-width="2"/><g font-size="13">${t(32, 24, '100', 'end')}${t(32, 74, '50', 'end')}${t(32, 124, '0', 'end')}${t(E + 8, Math.max(14, Y(P.percent) + 4), P.percent + ' %', 'start', 1)}${t(40, 141, short(a), 'start')}${t(X(mid), 141, short(mid))}${t(E, 141, short(P.today), 'end')}</g></svg>`);
  }
  /** Bars of finished work, one for each week. The current week is not over, so it is drawn lighter and left out of the average. */
  const one = v => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  function pace(P) {
    const R = P.pace, top = Math.max(1, ...R.weeks.map(w => w.done)); if (!R.weeks.length) return h`<p class="muted" style="padding-bottom:10px">Le rythme se mesure à partir du premier ticket terminé.</p>`;
    return h`<div class="pace" role="img" aria-label="Tickets terminés par semaine : ${R.weeks.map(w => `${w.now ? 'semaine en cours' : 'semaine du ' + short(w.from)}, ${w.done}`).join(' ; ')}">${R.weeks.map(w => h`<div><b>${w.done}</b><i style="height:${Math.round(w.done / top * 72)}px"${w.now ? new Raw(' data-now') : ''}></i><span>${w.now ? 'En cours' : short(w.from)}</span></div>`)}</div>
      <p class="mt-meta" style="padding:10px 0">${paceText(P)}</p>`;
  }
  const paceText = P => { const R = P.pace; return [R.whole ? `En moyenne, ${one(R.perWeek)} ${R.perWeek >= 2 ? 'tickets terminés' : 'ticket terminé'} par semaine complète` + (R.whole > 1 ? `, sur ${R.whole} semaines.` : '.') : 'La moyenne s’affichera après une semaine complète.', R.days ? `Un ticket prend ${one(R.days)} ${R.days >= 2 ? 'jours' : 'jour'} en moyenne, du début à la fin (${R.timed} tickets mesurés).` : `La durée moyenne s’affichera à partir de ${ENOUGH} tickets terminés avec une date de début : ${R.timed} pour l’instant.`].join(' '); };
  const DUE = { late: 'En retard', today: 'Aujourd’hui' };
  const dueText = (d, P) => d.late ? late(short(d.dueDate)) : d.today ? h`<strong style="font-weight:500">Aujourd’hui</strong>` : h`<span class="mt-meta">${d.dueDate ? short(d.dueDate) : dash(d.dueText) || 'Sans échéance'}</span>`;
  const byDue = (a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : (a.dueDate || '9999') > (b.dueDate || '9999') ? 1 : a.order - b.order;
  const holds = b => { const o = b.missions.map(m => m.order); return [o.length ? `Retient ${o.length > 1 ? 'les Epics' : 'l’Epic'} ${o.length > 1 ? o.slice(0, -1).join(', ') + ' et ' + o[o.length - 1] : o[0]}` : '', b.features.length ? `${o.length ? 'et' : 'Retient'} ${b.features.map(f => '« ' + f.title + ' »').join(', ')}` : ''].filter(Boolean).join(' '); };
  function dashboard(P) {
    const T = P.totals, k = (l, v, g) => h`<div><span class="mt-meta">${l}</span><div class="row">${g ? glyph(g) : ''}<span class="big">${v}</span></div></div>`;
    const active = P.features.filter(f => !f.isBlocked && (f.status === 'en_cours' || f.status === 'a_valider')), next = P.features.filter(f => f.state === 'a_faire' || f.state === 'prete').slice(0, 3);
    const open = P.decisions.filter(d => d.open).sort(byDue), lateN = open.filter(d => d.late).length, todayN = open.filter(d => d.today).length;
    const goal = (P.meta.milestones || []).filter(m => !m.done).sort((a, b) => a.date < b.date ? -1 : 1)[0], S = P.meta.sheet;
    const due = [lateN ? `${lateN} en retard` : '', todayN ? `${todayN} pour aujourd’hui` : ''].filter(Boolean).join(', ') || `${open.length} à traiter`;
    return [head('Où en est le projet', `Epic ${P.current.order} sur ${P.missions.length} : ${P.current.title.charAt(0).toLowerCase() + P.current.title.slice(1)}`, h`<div style="text-align:right" class="hide-s"><span class="mt-meta">Mis à jour le</span><br><strong style="font-size:13px;font-weight:600">${stamp(P.updatedAt)}</strong></div>`, h`<a class="mt-button plain" data-main href="#comptes-rendus" style="color:var(--on-ink)">${ic('doc', 17)}Rapport</a>`),
      P.signals.length ? h`<div class="note">${glyph('bloquee', 16)}<div><strong>${n(P.signals.length, 'information à compléter', 'informations à compléter')}</strong><br>${P.signals.slice(0, 5).map((s, i) => h`${i ? ' ; ' : ''}<a href="${(P.index[s.item.id] || {}).href || '#fonctionnalites'}">${s.item.title}</a> : ${s.text.toLowerCase()}`)}</div></div>` : '',
      h`<section class="mt-panel" style="padding-bottom:18px"><h2 class="sr">Avancement</h2><div class="score"><b>${P.percent} %</b><div>${missionLine(P)}</div></div>
        <div class="kpis">${k('Terminées', T.done, 'terminee')}${k('En cours', T.doing, 'en_cours')}${k('Restantes', T.left, 'a_faire')}${k('Bloquées', T.blocked, 'bloquee')}${goal ? k(`Prochain objectif, ${short(goal.date)}`, goal.label) : ''}</div>
        <p class="mt-meta" style="margin-top:12px">${n(T.features, 'Story', 'Stories')} et ${n(T.tasks, 'sous-tâche')}. ${P.units.length ? h`<a href="#lots">Par lot</a> : ${P.units.filter(x => x.done).length} tickets terminés sur ${P.units.length}, soit ${Math.round(P.units.filter(x => x.done).length / P.units.length * 100)} %. ` : ''}${S ? `Pendant la transition, le classeur compte ${S.done} tâches terminées sur ${S.total}, soit ${Math.round(S.done / S.total * 100)} % (${short(S.at)}).` : ''}</p></section>`,
      h`<div class="two"><div class="col">
        ${panel('En ce moment', active.length ? active.map(f => [row(f.title, [`Epic ${f.missionRef.order}`, f.tasks.length ? `${n(f.tasksDone, 'sous-tâche terminée', 'sous-tâches terminées')} sur ${f.tasks.length}` : ''].filter(Boolean).join(', '), status(f.state), '#f-' + f.id), f.tasks.filter(t => !t.done).map(t => h`<div class="mt-row sub"><div class="f">${t.title}</div><span class="g">${status(t.state)}</span></div>`)]) : h`<p class="muted" style="padding-bottom:10px">Aucune Story en cours.</p>`)}
        ${panel('Prochaines étapes', next.map(f => row(f.title, [`Epic ${f.missionRef.order}. `, departure(P, f)], h`<span class="mt-meta">${f.targetEnd ? (f.late ? late(short(f.targetEnd)) : short(f.targetEnd)) : 'À planifier'}</span>`, '#f-' + f.id)), more('Voir la semaine', '#semaine'))}
        ${panel('Avancement dans le temps', curve(P))}
        ${panel('Rythme', pace(P))}</div><div class="col">
        ${panel('À décider ou à réaliser', [h`<p class="mt-meta" style="margin:-6px 0 10px">${due}</p>`, open.slice(0, 4).map(d => row(d.actionTitle || d.title, [d.id, ...(d.gateIds || []).map(g => `porte ${g}`)].join(', '), dueText(d, P), '#d-' + d.id))], more(`Voir les ${open.length}`, '#decisions'))}
        ${panel('Ce qui bloque', P.blockers.length ? P.blockers.map(b => row(b.label, holds(b), '', b.gate ? '#g-' + b.gate.id : b.missions[0] ? '#mission-' + b.missions[0].order : '#f-' + b.features[0].id, glyph('bloquee'))) : h`<p class="muted" style="padding-bottom:10px">Rien ne bloque.</p>`, more('Voir les portes', '#portes'))}
        ${P.topRisks.length ? panel('Risques les plus élevés', P.topRisks.map(r => row(r.title, r.id, level(r.level), '#r-' + r.id)), more(`Voir les ${P.risks.length}`, '#risques')) : ''}
        ${panel('Dernières réalisations', P.history.filter(x => x.kind === 'terminee').slice(0, 4).map(x => row(x.text, '', h`<span class="mt-meta">${short(x.at)}</span>`, x.item && P.index[x.item] ? '#f-' + x.item : '', glyph('terminee'))), more('Voir l’activité', '#historique'))}</div></div>`];
  }

  // ---------- roadmap
  function roadmap(P, S) {
    const one = m => h`<details class="mis" id="mission-${m.order}" data-mis="${m.order}"${S.open.has(m.order) ? new Raw(' open') : ''}><summary>${ic('chev', 16)}<b class="muted">${m.order}</b><span><span class="nm">${m.title}</span><br><span class="mt-meta">${m.done ? n(m.total, 'Story', 'Stories') : m.waiting || m.objective}</span></span>${status(m.state)}<span class="row">${bar(m.doneCount, m.total, 52)}<span class="mt-meta">${m.doneCount} sur ${m.total}</span></span><span class="mt-meta">${missionDate(m)}</span></summary>
      ${m.done || m.waiting ? h`<p class="goal">${m.objective}${m.remaining ? h`<br>Reste ouvert : ${m.remaining}` : ''}</p>` : ''}
      ${m.features.map(f => [h`<div class="fe"><span><a href="#f-${f.id}">${f.title}</a>${mark(f)}</span>${status(f.state)}<span class="mt-meta">${f.tasks.length ? `${n(f.tasksDone, 'sous-tâche')} sur ${f.tasks.length}` : proofsShort(f)}</span><span class="mt-meta">${featureDate(f, P)}</span></div>`, f.tasks.map(t => h`<div class="fe sub"><span><a href="#f-${f.id}">${t.title}</a>${mark(t)}</span>${status(t.state)}<span class="mt-meta">${proofsShort(t)}</span><span class="mt-meta">${t.finishedAt ? short(t.finishedAt) : ''}</span></div>`)])}<div style="padding:10px 12px 2px 68px" class="misj">${comments(P, m)}<details class="orig" data-changes="missions/${m.id}"><summary>Historique de l’Epic</summary><div class="orig-body muted">Chargement…</div></details></div><div style="height:8px"></div></details>`;
    const all = P.missions.every(m => S.open.has(m.order));
    return [head('Roadmap', `${P.missions.length} Epics, ${P.percent} % réalisés`, btn(all ? 'Tout replier' : 'Tout déplier', 'fold'), S.canSave && btn('Exporter en PDF', 'pdf-roadmap', 'dl')), missionLine(P), h`<div class="col" style="gap:8px">${P.missions.map(one)}</div>`];
  }

  // ---------- Gantt
  function gantt(P, S) {
    const bounds = [...P.missions.flatMap(m => [m.realStart, m.realEnd, m.targetStart, m.targetEnd]), ...P.gates.filter(g => g.state !== 'franchie').map(g => g.targetDate), ...(P.meta.milestones || []).map(m => m.date), P.today].filter(isDay).sort();
    const monday = s => addDays(s, -((toDate(s).getDay() + 6) % 7)), full = S.ganttRange === 'tout';
    const first = full ? monday(bounds[0]) : monday(addDays(P.today, -7)), last = full ? addDays(monday(bounds[bounds.length - 1]), 14) : addDays(first, S.ganttRange === '3-semaines' ? 28 : 91);
    const days = daysBetween(first, last), X = s => daysBetween(first, s) / days * 100, pc = v => v.toFixed(2) + '%';
    const minW = full ? Math.max(680, days * 6.2) : S.ganttRange === '3-semaines' ? 460 : 680, step = full ? (days > 200 ? 4 : 2) : S.ganttRange === '3-semaines' ? 1 : 2;
    const inside = (a, b) => b >= first && a < last;
    const bar_ = (a, b, st, share, title, href) => { if (!inside(a, b)) return ''; const l = Math.max(0, X(a)), r = Math.min(100, X(addDays(b, 1))); return h`<a class="b" href="${href}" data-state="${st}" title="${title}" aria-label="${title}" style="left:${pc(l)};width:${pc(r - l)};--done:${Math.round(share * 100)}%"></a>`; };
    const label = (day, txt, muted, left) => { const p = X(day), right = left || p > 62; return h`<em class="${muted ? 'muted' : ''}" style="${right ? `right:calc(${pc(100 - p)} + 14px)` : `left:calc(${pc(Math.max(0, p))} + 14px)`}">${txt}</em>`; };
    const dia = (day, txt, done) => inside(day, day) ? h`<i data-state="${done ? 'done' : ''}" style="left:${pc(X(day))}" title="${txt}, ${long(day)}"></i>${label(day, txt, false, done && X(day) > 14)}` : '';
    const rows = []; const add = (left, body, cls = '') => rows.push([left, body, cls]);
    const gd = {}; P.gates.filter(g => g.state !== 'franchie' && g.targetDate).forEach(g => (gd[g.targetDate] = gd[g.targetDate] || []).push(g.id));
    const days_ = Object.keys(gd).sort();
    add(h`<a href="#portes"><b></b><span>Portes</span></a>`, days_.map((d, i) => { if (!inside(d, d)) return ''; const near = days_[i + 1] && X(days_[i + 1]) - X(d) < 8; return h`<i style="left:${pc(X(d))}" title="${gd[d].join(' et ')}, ${long(d)}"></i><em style="${near ? `right:calc(${pc(100 - X(d))} + 14px)` : `left:calc(${pc(X(d))} + 14px)`}">${gd[d].join(' et ')}</em>`; }));
    add(h`<div><b></b><span>Objectifs</span></div>`, (P.meta.milestones || []).map(m => dia(m.date, m.label, m.done)));
    const plan = () => label(addDays(P.today, full ? 5 : 2), 'À planifier', true);
    for (const m of P.missions) {
      const st = m.done ? 'done' : m.late ? 'late' : m.active ? 'doing' : '', tip = `${m.order}. ${m.title}, ${m.doneCount} sur ${m.total}`;
      const a = m.realStart || m.targetStart, b = m.done ? m.realEnd : m.targetEnd, body = a && b ? bar_(a, b, st, m.share, tip, '#mission-' + m.order) : b ? h`${inside(b, b) ? h`<i style="left:${pc(X(b))}" title="${long(b)}"></i>` : ''}${inside(b, b) && label(b, `${m.targetSource === 'estimation' ? 'Avant' : 'Au plus tard'} le ${short(b)}`, true)}` : label(addDays(P.today, full ? 5 : 2), 'À planifier' + (m.waiting ? `, ${m.waiting.charAt(0).toLowerCase() + m.waiting.slice(1)}` : ''), true);
      if (S.ganttView === 'missions') { add(h`<a href="#mission-${m.order}" title="${m.title}"><b>${m.order}</b><span>${m.short || m.title}</span></a>`, body); continue; }
      add(h`<a class="gm" href="#mission-${m.order}" title="${m.title}"><b>${m.order}</b><span>${m.short || m.title}</span></a>`, '', 'gm');
      for (const f of m.features) { const s = f.startedAt || f.targetStart || f.finishedAt, e = f.done ? f.finishedAt : f.targetEnd; add(h`<a href="#f-${f.id}" title="${f.title}"><span>${f.title}</span>${mark(f)}</a>`, s && e ? bar_(s, e, f.done ? 'done' : f.late ? 'late' : f.state === 'en_cours' ? 'doing' : '', f.done ? 1 : f.tasks.length ? f.tasksDone / f.tasks.length : 0, f.title, '#f-' + f.id) : e ? h`${inside(e, e) ? [h`<i style="left:${pc(X(e))}"></i>`, label(e, `Avant le ${short(e)}`, true)] : ''}` : plan()); }
    }
    const weeks = []; for (let d = first, i = 0; d < last; d = addDays(d, 7), i++) weeks.push(h`<span class="gw${i % step ? ' m' : ''}" style="left:${pc(X(d))}">${i % step === 0 && Math.abs(daysBetween(d, P.today)) > (full ? 12 : 4) ? short(d) : ''}</span>`);
    return [head('Chronologie', 'Dates réelles pour le passé, dates prévues pour la suite', seg(S.ganttView, 'ganttView', [['missions', 'Epics'], ['fonctionnalites', 'Stories']]), seg(S.ganttRange, 'ganttRange', [['3-semaines', '4 semaines'], ['3-mois', '3 mois'], ['tout', 'Tout']])),
      h`<div class="gantt"><div class="gn"><div></div>${rows.map(r => r[0])}</div><div class="gs" id="gs" tabindex="0" aria-label="Calendrier, défilement horizontal"><div class="gb" style="min-width:${Math.round(minW)}px">${weeks}<div style="height:34px"></div>${rows.map(r => h`<div class="gr ${r[2]}">${r[1]}</div>`)}<div class="now" style="left:${pc(X(P.today))}"><span>Aujourd’hui</span></div></div></div></div>`,
      h`<div class="legend"><span><i style="background:var(--fill-done);border-color:var(--fill-done)"></i>Terminé</span><span><i style="background:var(--fill-doing);border-color:var(--fill-doing)"></i>En cours</span><span><i></i>Prévu</span><span><i style="border:2px solid var(--status-blocked)"></i>En retard</span><span><i class="d"></i>Objectif, porte ou date limite</span>${S.ganttView === 'missions' ? '' : h`<span class="crit">${ic('flag', 14)}Priorité haute, pas encore terminé</span>`}</div>`,
      h`<p class="mt-meta">Les fins des Epics ${P.missions.filter(m => m.targetSource === 'estimation' && !m.done).map(m => m.order).join(' et ') || 'à venir'} sont des estimations. Les autres dates à venir viennent du planning d’origine.</p>`];
  }

  // ---------- features: table and Kanban
  const FTABS = [['toutes', 'Toutes', () => true], ['en-cours', 'En cours', f => !f.isBlocked && (f.status === 'en_cours' || f.status === 'a_valider')], ['restantes', 'Restantes', f => f.state === 'a_faire' || f.state === 'prete'], ['possibles', 'Possibles', f => f.flow === 'possible'], ['bloquees', 'Bloquées', f => f.isBlocked], ['terminees', 'Terminées', f => f.done]];
  const WHEN = { '': () => true, retard: f => f.late, '14j': (f, P) => !f.done && f.targetEnd && f.targetEnd >= P.today && f.targetEnd <= addDays(P.today, 14), dates: f => !f.done && f.targetEnd, planifier: f => !f.done && !f.targetEnd };
  function filtered(P, S) {
    const F = S.filters, q = fold(F.texte || '').trim();
    return P.features.filter(f => (!F.mission || f.mission === F.mission) && (!F.priorite || f.priority === F.priorite || f.tasks.some(t => t.priority === F.priorite)) && (!F.lot || f.lot === F.lot || f.tasks.some(t => t.lot === F.lot)) && (WHEN[F.date || ''] || WHEN[''])(f, P) && (!q || fold([f.id, f.title, f.summary, f.description, ...f.tasks.flatMap(t => [t.id, t.title])].join(' ')).includes(q)));
  }
  const lots = f => [...new Set([f.lot, ...f.tasks.map(t => t.lot)].filter(Boolean))].join(', ');
  function features(P, S) {
    const all = filtered(P, S), any = Object.values(S.filters).some(Boolean), kan = S.featView === 'kanban', F = S.filters;
    const order = sorter(S, 'fonctionnalites', [f => f.title, f => f.missionRef.order, f => rank(f.state), f => (f.priority === 'haute' ? 0 : f.critical ? 1 : 2), f => (f.done ? f.finishedAt : f.targetEnd), f => lots(f), f => proofsShort(f)]), list = order.rows(all.filter(FTABS.find(t => t[0] === S.featTab)[2]));
    const lotList = [...new Set(P.features.flatMap(f => [f.lot, ...f.tasks.map(t => t.lot)]).filter(Boolean))].sort();
    const top = [head('Backlog', `${n(P.totals.features, 'Story', 'Stories')} et ${n(P.totals.tasks, 'sous-tâche')}, dans l’ordre de la roadmap`, seg(S.featView, 'featView', [['tableau', 'Liste'], ['kanban', 'Tableau Kanban']]), S.canSave && btn('Exporter en CSV', 'csv-features', 'dl')),
      h`<div class="filters"><label class="sr" for="texte">Filtrer par mot</label><input id="texte" type="search" data-filter="texte" placeholder="Filtrer par mot ou identifiant" value="${F.texte || ''}">${select('mission', 'Epic', F.mission, [['', 'Tous les Epics'], ...P.missions.map(m => [m.id, `${m.order}. ${m.short || m.title}`])])}${select('priorite', 'Priorité', F.priorite, [['', 'Toutes les priorités'], ['haute', 'Haute'], ['normale', 'Moyenne']])}${select('lot', 'Lot', F.lot, [['', 'Tous les lots'], ...lotList.map(l => [l, `Lot ${l}`])])}${select('date', 'Échéance', F.date, [['', 'Toutes les échéances'], ['retard', 'En retard'], ['14j', 'Dans les 14 jours'], ['dates', 'Avec une date prévue'], ['planifier', 'À planifier']])}${any ? btn('Effacer', 'clear-filters', 'x') : ''}</div>`];
    if (!kan) top.push(tabs(S.featTab, 'featTab', FTABS.map(t => [t[0], t[1], all.filter(t[2]).length])));
    if (!(kan ? all : list).length) return [...top, empty('Aucune Story avec ces filtres', 'Retirez un filtre pour élargir la recherche.', any && btn('Effacer les filtres', 'clear-filters'))];
    if (kan) {
      const cols = [['a_faire', 'À faire', f => f.state === 'a_faire' || f.state === 'prete'], ['bloquee', 'Bloqué', f => f.isBlocked], ['en_cours', 'En cours', f => f.state === 'en_cours'], ['a_valider', 'En revue', f => f.state === 'a_valider'], ['terminee', 'Terminé', f => f.done]];
      return [...top, h`<div class="kan" tabindex="0" aria-label="Kanban, défilement horizontal">${cols.map(([k, l, t]) => { let L = all.filter(t); if (k === 'terminee') L = L.slice().sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1)); const shown = S.kanOpen.has(k) ? L : L.slice(0, 4);
        return h`<section aria-label="${l}"><h2>${status(k, l)}<span class="mt-meta">${L.length}</span></h2>${shown.map(f => h`<a class="card" href="#f-${f.id}"><span class="mt-meta">Epic ${f.missionRef.order}${f.priority === 'haute' ? ', priorité haute' : ''}</span><span class="mt-title">${f.title}</span><span class="mt-meta">${f.isBlocked ? f.blocked.reason : f.done ? [short(f.finishedAt), proofsShort(f)].filter(Boolean).join(', ') : f.flow === 'possible' ? 'Possible maintenant' : f.state === 'en_cours' && f.tasks.length ? `${n(f.tasksDone, 'sous-tâche')} sur ${f.tasks.length}` : featureDate(f, P)}</span>${signal(f)}</a>`)}${!L.length ? h`<p class="mt-meta" style="padding:4px 2px">${k === 'a_valider' ? 'Rien en revue. Une Story arrive ici quand toutes ses sous-tâches sont livrées.' : 'Aucune Story.'}</p>` : ''}${L.length > 4 ? h`<button type="button" class="mt-button" data-act="kan" data-value="${k}">${shown.length < L.length ? `Voir les ${L.length - shown.length} autres` : 'Voir moins'}</button>` : ''}</section>`; })}</div>`];
    }
    return [...top, table(['Story', 'Epic', 'Statut', 'Priorité', 'Date', 'Lot', 'Preuve'], list.map(f => [h`<a href="#f-${f.id}">${f.title}</a>${f.signals ? [new Raw('<br>'), signal(f)] : ''}`, h`<span title="${f.missionRef.title}">${f.missionRef.order}</span>`, status(f.state), h`${PRIORITY[f.priority] || ''}${mark(f)}`, h`<span class="nw">${featureDate(f, P)}</span>`, lots(f) && h`<span>${lots(f).split(', ').map(l => [tag(l), ' '])}</span>`, proofsShort(f)]), '', order), h`<p class="mt-meta">${n(list.length, 'ligne affichée', 'lignes affichées')} sur ${P.features.length}</p>`];
  }

  // ---------- one feature
  const origin = (id, tab, row_) => h`<details class="orig" data-orig="${tab}" data-row="${row_ || ''}" data-id="${id}"><summary>Voir la ligne d’origine</summary><div class="orig-body muted">Chargement…</div></details>`;
  const originPanel = (P, ids) => h`<div class="side-panel"><h2>Origine</h2><p class="mt-meta" style="margin-bottom:8px">Ligne du classeur au ${long(P.meta.finalCopy || P.meta.copyDate)}, gardée telle quelle.</p>${ids.map(([id, tab, r, lab]) => h`<div>${tag(lab || id)}${origin(id, tab, r)}</div>`)}</div>`;
  const reopened = x => (x.reopened || []).map((r, i) => h`${i ? new Raw('<br>') : ''}Le ${long(r.at)} : ${r.reason}${r.finishedAt ? ` Elle avait été terminée le ${long(r.finishedAt)}.` : ''}`);
  function taskBlock(P, t) {
    const extra = [['Description', text(P, t.description, t.id)], ['Critère', text(P, t.acceptance, t.id)], ['Motif du blocage', t.isBlocked && linked(P, t.blocked.reason)], ['Départ', !t.done && departure(P, t)], ['À vérifier', toCheck(P, t).map((x, i) => [i ? ' ' : '', x])], ['Date de début', long(t.startedAt)], ['Réouverture', reopened(t)], ['Est bloqué par', dash(t.depsText) && linked(P, t.depsText, t.id)], ['Tests', dash(t.testsText) && linked(P, t.testsText)], ['Notes', text(P, t.notes, t.id)], ['Planning d’origine', (t.originalStart || t.plannedWeek) && [range(t.originalStart, t.originalEnd), dash(t.plannedWeek)].filter(Boolean).join(', ')]];
    const has = t.sourceId, line = h`<span class="row" style="flex:1">${status(t.state)}</span><span class="mt-meta" style="flex:none">${[proofsShort(t), t.finishedAt && short(t.finishedAt)].filter(Boolean).join(', ')}</span>`;
    return h`<div class="mt-row wrap" style="gap:4px 12px"><div class="f" style="flex:1 1 260px"><span class="mt-title">${t.title}${mark(t)}</span>${t.summary ? h`<span class="mt-meta">${t.summary}</span>` : ''}${signal(t)}${has ? h`<details class="orig"><summary class="mt-meta">${t.sourceId}, détails</summary><div style="padding:8px 0">${kv(extra)}${origin(t.sourceId, 'taches')}</div></details>` : ''}${(t.comments || []).length ? h`<details class="orig"><summary class="mt-meta">${n(t.comments.length, 'commentaire')}</summary>${commentList(P, t)}</details>` : ''}</div><span class="row" style="flex:0 1 250px;justify-content:space-between">${line}</span></div>`;
  }
  function feature(P, id) {
    const f = P.features.find(x => x.id === id); if (!f) return missing();
    const m = f.missionRef, pr = [...(f.proofs || []).map(p => ({ ...p, done: f.done })), ...f.tasks.flatMap(t => (t.proofs || []).map(p => ({ ...p, of: t.title, done: t.done })))], seen = new Set(), uniq = pr.filter(p => { const k = p.type + String(p.ref).slice(0, 7); return seen.has(k) ? false : seen.add(k); });
    const hist = P.history.filter(x => x.item === f.id), used = (P.usedBy[f.id] || []).filter(x => x !== f.id), risk = used.filter(x => P.index[x] && P.index[x].kind === 'risk'), next = used.filter(x => P.index[x] && P.index[x].kind !== 'risk');
    const deps = (f.deps || []).filter(x => P.index[x]);
    return [h`<nav class="crumbs" aria-label="Fil d’Ariane"><a href="#roadmap">Roadmap</a>${ic('chev', 13)}<a href="#mission-${m.order}">Epic ${m.order}, ${m.title.charAt(0).toLowerCase() + m.title.slice(1)}</a><span class="grow"></span>${btn('Copier le lien', 'copy-link', 'link')}</nav>`,
      h`<div class="fiche"><div class="col" style="gap:26px"><div><h1 style="font-size:28px">${f.title}</h1><p class="muted" style="font-size:15px;margin-top:6px;max-width:76ch">${f.summary || f.description || ''}</p>${signal(f)}</div>
        ${f.isBlocked ? h`<div class="note">${glyph('bloquee', 16)}<div><strong>Bloquée${f.blocked.since ? ` depuis le ${long(f.blocked.since)}` : ''}</strong><br>${linked(P, f.blocked.reason)}</div></div>` : ''}
        ${toCheck(P, f).length ? h`<div class="note">${glyph('a_valider', 16)}<div><strong>À vérifier</strong><br>${toCheck(P, f).map((x, i) => [i ? new Raw('<br>') : '', x])}</div></div>` : ''}
        ${(f.reopened || []).length ? h`<div class="note">${glyph('a_valider', 16)}<div><strong>Rouverte</strong><br>${reopened(f)}</div></div>` : ''}
        ${f.sheetGap ? h`<div class="note">${glyph('a_valider', 16)}<div><strong>Écart avec le classeur</strong><br>${f.sheetGap} Le statut affiché ici suit les livraisons.</div></div>` : ''}
        ${f.tasks.length ? h`<section><div class="row"><h2>Sous-tâches</h2><span class="mt-meta">${n(f.tasksDone, 'terminée')} sur ${f.tasks.length}</span></div><div>${f.tasks.map(t => taskBlock(P, t))}</div></section>` : ''}
        ${f.summary && f.description ? h`<section><h2>Description</h2>${text(P, f.description, f.id)}</section>` : ''}
        ${dash(f.acceptance) ? h`<section><h2>Critère d’acceptation</h2>${text(P, f.acceptance, f.id)}</section>` : ''}
        ${dash(f.testsText) ? h`<section><h2>Tests associés</h2>${text(P, f.testsText)}${(f.testIds || []).map(x => P.index[x]).filter(Boolean).map(t => row(t.title, t.id, status(t.state), t.href))}</section>` : ''}
        <section><h2>Preuves</h2>${uniq.length ? proofs(P, uniq.slice(0, 12)) : h`<p class="muted">Aucune preuve pour l’instant.</p>`}</section>
        ${f.notes ? h`<section><h2>Notes</h2>${text(P, f.notes, f.id)}</section>` : ''}
        ${comments(P, f)}
        <section><h2>Activité</h2>${hist.length ? h`<div>${hist.map(x => h`<div class="mt-row" style="align-items:flex-start"><span class="mt-meta g" style="flex:0 0 112px">${stamp(x.at)}</span><div class="f"><span class="mt-title">${x.text}</span><span class="mt-meta">${KINDS[x.kind] || ''}</span></div></div>`)}</div>` : h`<p class="muted">Aucun événement daté pour cette Story.</p>`}</section>
        ${journal('features/' + f.id)}</div>
      <div class="col" style="gap:14px"><div class="side-panel">${kv([['Statut', status(f.state)], ['Départ', departure(P, f)], ['Priorité', PRIORITY[f.priority]], ['Epic', h`<a href="#mission-${m.order}">${m.order}. ${m.short || m.title}</a>`], ['Date de début', long(f.startedAt)], ['Terminé le', long(f.finishedAt)], ['Échéance', !f.done && (f.targetEnd ? h`${f.targetStart ? `Du ${long(f.targetStart)} au ${long(f.targetEnd)}` : `Avant le ${long(f.targetEnd)}`}${f.targetSource === 'estimation' ? h`<br><span class="mt-meta">Estimation</span>` : ''}` : 'À planifier')], ['Planning d’origine', (f.originalStart || dash(f.plannedWeek)) && [range(f.originalStart, f.originalEnd), dash(f.plannedWeek)].filter(Boolean).join(', ')], ['Est bloqué par', deps.length ? refs(P, deps) : dash(f.depsText) && linked(P, f.depsText, f.id)], ['Bloque', refs(P, next)], ['Risques', risk.map((x, i) => [i ? ', ' : '', h`<a href="#r-${x}" title="${P.index[x].title}">${x}</a>`])], ['Lot', tag(f.lot)], ['Références', dash(f.references) && linked(P, f.references)]])}</div>
        ${f.sourceId ? originPanel(P, [[f.sourceId, 'taches']]) : ''}</div></div>`];
  }

  // ---------- history
  const HT = [['tout', 'Tout', () => true], ['realisations', 'Réalisations', x => x.kind === 'terminee'], ['validations', 'Validations', x => x.kind === 'validee'], ['decisions', 'Décisions', x => x.kind === 'decision'], ['blocages', 'Blocages', x => x.kind === 'bloquee' || x.kind === 'debloquee']];
  const inPeriod = (x, P, k) => { if (!k || k === 'tout') return true; const d = isoDay(toDate(x.at)); return k === 'jour' ? d === P.today : k === '7j' ? d > addDays(P.today, -7) && d <= P.today : d > addDays(P.today, -30) && d <= P.today; };
  function history(P, S) {
    const base = P.history.filter(x => inPeriod(x, P, S.histPeriod)), L = base.filter(HT.find(t => t[0] === S.histTab)[2]), days = {};
    L.forEach(x => (days[isoDay(toDate(x.at))] = days[isoDay(toDate(x.at))] || []).push(x));
    const first = P.history[P.history.length - 1];
    return [head('Activité', first ? `${n(P.history.length, 'événement')} depuis le ${long(first.at)}` : 'Aucun événement', S.canSave && btn('Exporter en CSV', 'csv-history', 'dl')),
      h`<div class="filters">${select('histPeriod', 'Période', S.histPeriod, [['tout', 'Toute la période'], ['jour', 'Aujourd’hui'], ['7j', '7 derniers jours'], ['30j', '30 derniers jours']])}</div>`,
      tabs(S.histTab, 'histTab', HT.map(t => [t[0], t[1], base.filter(t[2]).length])),
      L.length ? Object.keys(days).sort().reverse().map(d => panel(cap(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })), days[d].map(x => { const m = P.index[x.mission], pr = /\bPR (\d+)\b/.exec(x.text), it = x.item && P.index[x.item]; return h`<div class="ev"><span class="mt-meta">${time(x.at)}</span><span class="mt-meta" style="font-weight:500">${KINDS[x.kind] || ''}</span><div>${it ? h`<a href="${it.href}">${x.text}</a>` : h`<span class="mt-title">${x.text}</span>`}${m ? h`<br><a class="mt-meta" style="font-weight:400;color:var(--ink-muted)" href="${m.href}">Epic ${m.item.order}, ${m.item.short || m.title}</a>` : ''}</div><span class="mt-meta">${pr ? pr[0] : ''}</span></div>`; }))) : empty('Aucun événement sur cette période', 'Choisissez une période plus longue ou un autre type.')];
  }

  // ---------- filters of the registers: one line of choices, the same everywhere
  const lotsIn = (P, s) => P.lots.map(l => l.id).filter(id => new RegExp(`(^|[^\\w-])${id.replace(/[.]/g, '\\.')}(?![\\w-])`).test(s || ''));
  const BARS = {
    decisions: { list: P => P.decisions, by: { responsable: x => [x.ownerRole], lot: (x, P) => lotsIn(P, x.lots), porte: x => x.gateIds || [] } },
    portes: { list: () => [], by: { responsable: x => [x.ownerRole], statut: x => [x.status] } },
    tests: { list: P => P.tests, by: { niveau: x => [x.level], lot: (x, P) => lotsIn(P, x.lots) } },
    risques: { list: P => P.risks, by: { responsable: x => [x.ownerRole], statut: x => [x.status] } },
  };
  const EACH = { responsable: ['Responsable', 'Tous les responsables'], lot: ['Lot', 'Tous les lots'], porte: ['Porte', 'Toutes les portes'], statut: ['Statut', 'Tous les statuts'], niveau: ['Niveau', 'Tous les niveaux'] };
  const picked = (S, page) => (S.regs || {})[page] || {};
  const within = (P, S, page) => { const F = picked(S, page), q = fold(F.texte || '').trim(), by = Object.entries(BARS[page].by).filter(([k]) => F[k]);
    return x => by.every(([k, f]) => f(x, P).includes(F[k])) && (!q || fold([x.id, x.title, x.actionTitle, x.notes, x.actionDescription, x.actionNotes, x.criteria, x.proof, x.mitigation, x.expectedProof].join(' ')).includes(q)); };
  function filterBar(P, S, page, list = BARS[page].list(P)) {
    const F = picked(S, page), field = k => `${page}-${k}`;
    return h`<div class="filters"><label class="sr" for="${field('texte')}">Filtrer par mot</label><input id="${field('texte')}" type="search" data-reg="${page}:texte" placeholder="Filtrer par mot ou identifiant" value="${F.texte || ''}">${Object.entries(BARS[page].by).map(([k, f]) => {
      const values = [...new Set([...list.flatMap(x => f(x, P)), F[k]].filter(Boolean))].sort((a, b) => (k === 'statut' ? rank(a) - rank(b) : a.localeCompare(b, 'fr', { numeric: true })));
      return values.length > 1 || F[k] ? h`<label class="sr" for="${field(k)}">${EACH[k][0]}</label><select id="${field(k)}" data-reg="${page}:${k}"><option value="">${EACH[k][1]}</option>${values.map(v => h`<option value="${v}"${v === F[k] ? new Raw(' selected') : ''}>${k === 'statut' ? (STATUS[v] || [v])[0] : k === 'lot' ? 'Lot ' + v : v}</option>`)}</select>` : '';
    })}${Object.values(F).some(Boolean) ? btn('Effacer', 'clear-' + page, 'x') : ''}</div>`;
  }

  // ---------- lots, and how many items stand at each status
  const period = l => l.plannedStart || l.plannedEnd ? range(l.plannedStart, l.plannedEnd) : l.plannedText || '';
  const pct = x => Math.round(x * 100) + ' %';
  const TONES = { todo: '', doing: '--fill-doing', review: '--status-review', done: '--fill-done', blocked: '--status-blocked' };
  const spreadPanel = (title, list, href) => { const total = list.reduce((a, x) => a + x[1], 0); return total ? panel(title, h`<div class="split" aria-hidden="true">${list.map(([k, c]) => { const v = TONES[(STATUS[k] || [])[1]]; return h`<span style="flex:${c}${v ? `;background:var(${v});border-color:var(${v})` : ''}"></span>`; })}</div><dl class="spread">${list.map(([k, c]) => h`<dt>${status(k)}</dt><dd>${c}</dd><dd class="muted">${pct(c / total)}</dd>`)}</dl>`, more(`Voir les ${total}`, href)) : ''; };
  function lotsPage(P, S) {
    const planned = P.lots.filter(l => l.planned), order = sorter(S, 'lots', [l => l.id, l => l.title, l => l.total, l => l.done, l => l.doing, l => l.blocked, l => l.share, l => l.plannedStart]);
    // The lots without a record have neither title nor period: their table is shorter, and it is not sorted.
    const lines = (list, all) => table(['Lot', ...(all ? ['Intitulé'] : []), 'Tickets', 'Terminés', 'En cours', 'Bloqués', 'Avancement', ...(all ? ['Période prévue'] : [])], (all ? order.rows(list) : list).map(l => [h`<a href="#l-${l.id}">${l.id}</a>`, ...(all ? [l.title ? h`<a href="#l-${l.id}">${l.title}</a>` : ''] : []), l.total, l.done, l.doing, l.blocked ? h`<strong class="mt-late">${l.blocked}</strong>` : 0, h`<span class="row">${bar(l.done, l.total)}<span class="mt-meta">${pct(l.share)}</span></span>`, ...(all ? [period(l)] : [])]), 'lots', all && order);
    const others = P.lots.filter(l => !l.planned), full = planned.filter(l => l.total && l.done === l.total).length, done = P.units.filter(x => x.done).length;
    if (!P.lots.length) return [head('Avancement par lot', 'Aucun lot'), empty('Aucun lot pour l’instant', 'Un lot apparaît ici dès qu’un ticket le nomme.')];
    return [head('Avancement par lot', `${done} tickets terminés sur ${P.units.length}, soit ${pct(P.units.length ? done / P.units.length : 0)}${planned.length ? `. ${n(full, 'lot terminé', 'lots terminés')} sur ${planned.length}` : ''}`, S.canSave && btn('Exporter en CSV', 'csv-lots', 'dl')),
      planned.length ? lines(planned, true) : '', others.length ? [planned.length ? h`<h2>Lots ajoutés en cours de route</h2>` : '', lines(others)] : '',
      h`<h2>Répartition par statut</h2><div class="spreads">${spreadPanel('Tickets des lots', P.spreads.tasks, '#fonctionnalites')}${spreadPanel('Décisions', P.spreads.decisions, '#decisions')}${spreadPanel('Actions du propriétaire', P.spreads.actions, '#decisions')}${spreadPanel('Tests', P.spreads.tests, '#tests')}</div>`,
      h`<p class="mt-meta">Ce calcul compte chaque Story ou sous-tâche rattachée à un lot. L’avancement général, lui, pondère les Epics selon leur taille : ${P.percent} %.</p>`];
  }
  function lot(P, id) {
    const l = P.lots.find(x => x.id === id); if (!l) return missing(); const used = (P.usedBy[id] || []).filter(x => !l.work.some(w => w.id === x));
    return [h`<nav class="crumbs" aria-label="Fil d’Ariane"><a href="#lots">Lots</a>${ic('chev', 13)}<span>${id}</span><span class="grow"></span>${btn('Copier le lien', 'copy-link', 'link')}</nav>`,
      head(`Lot ${id}${l.title ? ' : ' + l.title : ''}`, `${l.done} sur ${l.total} terminés${l.blocked ? `, ${n(l.blocked, 'bloqué')}` : ''}${period(l) ? `. Période prévue : ${period(l)}` : ''}`), l.notes ? text(P, l.notes) : '',
      table(['Ticket', 'ID', 'Statut', 'Date', 'Preuve'], l.work.map(x => { const f = x.feature || x; return [h`<a href="#f-${f.id}">${x.title}</a>${mark(x)}${x.isBlocked ? h`<br><span class="mt-meta">Bloqué par ${linked(P, x.blocked.reason)}</span>` : ''}`, x.sourceId || '', status(x.state), h`<span class="nw">${x.feature ? (x.done ? short(x.finishedAt) : x.targetEnd ? `Avant le ${short(x.targetEnd)}` : 'À planifier') : featureDate(x, P)}</span>`, proofsShort(x)]; })),
      used.length ? h`<section class="col" style="gap:8px"><h2>Attendu par</h2><div>${refs(P, used)}</div></section>` : '', comments(P, l), l.planned && journal('registers/lots/items/' + id)];
  }
  const rules = P => [head('Règles du projet', 'Le cadre et les règles de suivi, repris tels quels'), P.rules.length ? P.rules.map(r => panel(r.title, h`<div style="padding-bottom:10px">${text(P, r.text)}</div>`)) : empty('Aucune règle pour l’instant', 'Les règles apparaissent ici dès qu’elles sont enregistrées.')];

  /** Codes and acronyms. A word typed here also finds a code that has no line of its own, such as AR-02 or TT-I7. */
  function glossary(P, S, id) {
    const typed = (picked(S, 'codes').texte || '').trim(), q = fold(typed), word = P.glossary.find(w => w.id === id), one = typed ? explain(P, typed.toUpperCase()) || explain(P, typed) : id ? explain(P, word ? word.example || shape(word) : id) : null;
    const L = P.glossary.filter(w => !(one && shape(w) === one.code) && (!q || fold([shape(w), w.example, w.title, w.text, w.context].join(' ')).includes(q))), by = (a, b) => (a.example || shape(a)).localeCompare(b.example || shape(b), 'fr', { numeric: true });
    const part = (title, list, first) => list.length > 0 && panel(title, h`<div data-plain>${table([first, 'Signification', 'Description', 'Contexte'], list.map(w => [h`<strong class="nw">${w.example || shape(w)}</strong>`, w.title, w.text, h`<span class="muted">${w.context}</span>`]), 'words')}</div>`, h`<span class="mt-meta">${list.length}</span>`);
    return [head('Codes et acronymes', 'Ce que veulent dire les codes et les abréviations du projet. Dans les pages, passez sur un code souligné en pointillé, ou touchez-le : son explication s’affiche.'),
      h`<div class="filters"><label class="sr" for="codes-texte">Chercher un code ou un mot</label><input id="codes-texte" type="search" data-reg="codes:texte" placeholder="Un code ou un mot, comme ${(P.glossary.find(isFamily) || {}).example || 'API'}" value="${typed ? picked(S, 'codes').texte : ''}">${typed ? btn('Effacer', 'clear-codes', 'x') : ''}</div>`,
      one && panel(h`<span data-plain>${one.code}</span>`, h`<div data-plain style="padding-bottom:12px">${kv([['Signification', one.title], ['Famille', one.kind], ['Description', one.text], ['Contexte', one.context], ['État', one.state && status(one.state)], ['Fiche', one.href && h`<a href="${one.href}">Ouvrir la fiche</a>`]])}</div>`),
      part('Familles de codes', L.filter(isFamily).sort((a, b) => a.order - b.order), 'Exemple'), part('Codes', L.filter(w => !isFamily(w) && /\d/.test(shape(w))).sort(by), 'Code'), part('Acronymes et mots', L.filter(w => !isFamily(w) && !/\d/.test(shape(w))).sort(by), 'Acronyme'),
      !L.length && !one && (P.glossary.length ? empty('Aucun code ne correspond', 'Essayez un autre code ou un mot de son explication.', btn('Effacer', 'clear-codes')) : empty('Aucune explication pour l’instant', 'Les codes apparaissent ici dès qu’ils sont expliqués.'))];
  }

  // ---------- decisions and actions
  const DT = [['a-traiter', 'À traiter', d => d.open], ['attendre', 'Peuvent attendre', d => d.status === 'peut_attendre'], ['decidees', 'Décidées', d => d.status === 'decidee' || d.status === 'realisee'], ['toutes', 'Toutes', () => true]];
  function decisions(P, S, id) {
    const kept = P.decisions.filter(within(P, S, 'decisions')), chosen = P.decisions.find(d => d.id === id), test = DT.find(t => t[0] === S.decTab)[2];
    const L = kept.filter(d => test(d)).sort(S.decTab === 'decidees' ? (a, b) => ((a.decidedAt || '') < (b.decidedAt || '') ? 1 : (a.decidedAt || '') > (b.decidedAt || '') ? -1 : a.order - b.order) : byDue);
    const cur = chosen || L[0], month = s => cap(fmt(s, { month: 'long', year: 'numeric' }));
    const key = d => S.decTab === 'decidees' ? (d.decidedAt ? month(d.decidedAt) : 'Date de décision inconnue') : d.late ? DUE.late : d.today ? DUE.today : d.open && d.dueDate ? month(d.dueDate) : d.open ? 'Sans date fixe' : STATUS[d.status][0], groups = new Map();
    L.forEach(d => { const k = key(d); groups.has(k) || groups.set(k, []); groups.get(k).push(d); });
    const nd = P.decisions.filter(d => d.isDecision).length, na = P.decisions.length - nd;
    return [head('Décisions et actions', `${P.decisions.length} fiches : ${n(nd, 'décision')} et ${na} autres actions du propriétaire`, S.canSave && btn('Exporter en CSV', 'csv-decisions', 'dl')), filterBar(P, S, 'decisions'),
      tabs(S.decTab, 'decTab', DT.map(t => [t[0], t[1], kept.filter(t[2]).length])),
      h`<div class="two dec ${chosen ? 'one' : ''}"><div class="mt-panel reg">${L.length ? [...groups].map(([k, ds]) => h`<h3>${k}<span>${ds.length}</span></h3>${ds.map(d => h`<a class="dr" href="#d-${d.id}"${d === cur ? new Raw(' aria-current="true"') : ''}><span class="mt-meta">${d.id}</span><span><span class="mt-title">${d.actionTitle || d.title}</span><span class="mt-meta">${(d.gateIds || []).length ? 'Porte ' + d.gateIds.join(', ') : dash(d.lots) ? 'Lot ' + d.lots : ''}</span></span>${status(d.status)}${d.open ? dueText(d, P) : h`<span class="mt-meta">${short(d.decidedAt)}</span>`}</a>`)}`) : h`<p class="muted" style="padding:18px">Aucune fiche ici.</p>`}</div>${cur ? h`<div class="sticky">${decision(P, cur, chosen)}</div>` : ''}</div>`];
  }
  function decision(P, d, back) {
    const used = (P.usedBy[d.id] || []), conds = P.gates.flatMap(g => g.conditions.filter(c => (c.links || []).includes(d.id)).map(c => [g, c]));
    return h`<div class="col" style="gap:14px">${back ? h`<a class="crumbs plain" href="#decisions">${ic('back', 16)}Toutes les fiches</a>` : ''}<div class="side-panel"><div class="row" style="margin-bottom:10px">${tag(d.id)}${status(d.status)}</div><h1 style="font-size:19px;overflow-wrap:anywhere">${d.actionTitle || d.title}</h1>${d.actionTitle && d.title !== d.actionTitle ? h`<p class="txt" style="margin-top:8px">${linked(P, d.title, d.id)}</p>` : ''}${d.actionDescription && !/^Décision du propriétaire \(détail/.test(d.actionDescription) ? h`<p class="muted txt" style="margin-top:6px">${linked(P, d.actionDescription, d.id)}</p>` : ''}<div style="height:14px"></div>
      ${kv([[d.open ? 'Échéance' : 'Échéance prévue', d.open ? dueText(d, P) : long(d.dueDate) || dash(d.dueText)], ['Décidée le', long(d.decidedAt)], ['Réalisée le', long(d.actionDoneAt)], ['Responsable', d.ownerRole], ['Portes', refs(P, d.gateIds)], ['Conditions', conds.map(([g, c], i) => h`${i ? new Raw('<br>') : ''}${c.title}`)], ['Lots', dash(d.lots) && linked(P, d.lots)], ['Débloque', dash(d.unlocks) && linked(P, d.unlocks)], ['Liée à', refs(P, used)], ['Notes', text(P, d.notes, d.id)], ['Suivi', text(P, d.actionNotes, d.id)]])}</div>${originPanel(P, [d.decisionRow && [d.id, 'decisions', d.decisionRow, 'Décisions'], d.actionRow && [d.id, 'actions', d.actionRow, 'Actions propriétaire']].filter(Boolean))}${(d.comments || []).length ? h`<div class="side-panel">${comments(P, d)}</div>` : ''}<div class="side-panel">${journal('registers/decisions/items/' + d.id)}</div></div>`;
  }

  // ---------- gates
  function gates(P, S, id) {
    const g = P.gates.find(x => x.id === id) || P.gates.find(x => x.state !== 'franchie') || P.gates[0]; if (!g) return missing();
    const order = sorter(S, 'portes', [c => c.title, c => c.expectedProof, c => rank(c.status), c => c.targetDate, c => c.ownerRole]), held = P.missions.filter(m => m.isBlocked && (m.blocked.by || []).includes(g.id)), hf = P.features.filter(f => f.isBlocked && (f.blocked.by || []).includes(g.id));
    return [head('Portes', 'Une porte est prête quand toutes ses conditions sont remplies. Le propriétaire prononce ensuite son ouverture.', S.canSave && btn('Exporter en CSV', 'csv-gates', 'dl')),
      h`<div class="gates">${P.gates.map(x => h`<a class="gate" href="#g-${x.id}"${x === g ? new Raw(' aria-current="true"') : ''}><span class="row"><strong class="big grow">${x.id}</strong>${status(x.state)}</span><p>${x.title}</p>${bar(x.filled, x.total, 150)}<span class="row mt-meta"><span class="grow">${x.filled} sur ${x.total}</span>${x.targetDate ? (x.state !== 'franchie' && x.targetDate < P.today ? late(short(x.targetDate)) : dayWord(x.targetDate, P)) : ''}</span></a>`)}</div>`,
      h`<div class="row wrap"><h2 class="grow" style="font-size:18px">${g.id} : ${g.title.charAt(0).toLowerCase() + g.title.slice(1)}</h2><span class="mt-meta">${held.length ? `Retient ${held.length > 1 ? 'les Epics' : 'l’Epic'} ${held.map(m => m.order).join(' et ')}` : hf.length ? `Retient ${n(hf.length, 'Story', 'Stories')}` : ''}</span></div>`,
      g.notice ? h`<div class="note">${glyph('a_valider', 16)}<div><strong>Exception en cours sur ${g.id}</strong><br>${linked(P, g.notice)}</div></div>` : '',
      filterBar(P, S, 'portes', g.conditions), table(['Condition', 'Preuve attendue', 'Statut', 'Date cible', 'Responsable', 'Commentaire'], order.rows(g.conditions.filter(within(P, S, 'portes'))).map(c => [h`<span style="font-weight:500">${linked(P, c.title)}</span>`, c.expectedProof, status(c.status), c.status === 'remplie' || c.status === 'franchie' ? `Remplie le ${short(c.actualDate)}` : c.targetDate ? (c.targetDate < P.today ? late(short(c.targetDate)) : dayWord(c.targetDate, P)) : '', c.ownerRole, [c.notes ? h`<span class="mt-meta txt">${linked(P, c.notes)}</span>` : '', commentList(P, c)]]), '', order), journal('registers/gates/items/' + g.id)];
  }

  // ---------- tests
  const TT = [['tous', 'Tous', () => true], ['reussis', 'Réussis', t => t.status === 'reussi'], ['executes', 'Exécutés', t => t.status === 'execute'], ['implementes', 'Implémentés', t => t.status === 'implemente'], ['specifies', 'Spécifiés', t => t.status === 'specifie'], ['echoues', 'Échoués', t => t.status === 'echoue']];
  function tests(P, S) {
    const c = k => P.tests.filter(t => t.status === k).length, kept = P.tests.filter(within(P, S, 'tests')), order = sorter(S, 'tests', [t => t.id, t => t.title, t => t.level, t => rank(t.status), t => t.executedAt, t => dash(t.lots)]), L = order.rows(kept.filter(TT.find(t => t[0] === S.testTab)[2])), k = (s, x, l) => h`<div class="row">${glyph(s)}<span class="big">${x}</span><span class="muted">${l}</span></div>`;
    return [head('Tests', `${P.tests.length} tests officiels, dont ${n(c('reussi'), 'réussi')}`, S.canSave && btn('Exporter en CSV', 'csv-tests', 'dl')),
      h`<div class="mt-panel" style="padding-bottom:18px"><div class="row wrap" style="gap:10px 30px">${k('reussi', c('reussi'), 'réussis')}${k('execute', c('execute'), 'exécutés, à confirmer')}${c('implemente') ? k('implemente', c('implemente'), 'implémentés') : ''}${k('specifie', c('specifie'), 'spécifiés, pas encore exécutés')}${c('echoue') ? k('echoue', c('echoue'), 'échoués') : ''}</div><div class="split">${[['reussi', '--fill-done'], ['execute', '--status-review'], ['implemente', '--status-doing'], ['echoue', '--status-blocked'], ['specifie', '']].filter(([s]) => c(s)).map(([s, v]) => h`<span style="flex:${c(s)};${v ? `background:var(${v});border-color:var(${v})` : ''}"></span>`)}</div></div>`,
      filterBar(P, S, 'tests'), tabs(S.testTab, 'testTab', TT.filter(t => !['implementes', 'echoues'].includes(t[0]) || P.tests.some(t[2])).map(t => [t[0], t[1], kept.filter(t[2]).length])),
      table(['Test', 'Nom', 'Niveau', 'Statut', 'Exécuté le', 'Lot'], L.map(t => [t.id, h`<a href="#t-${t.id}">${t.title}</a>`, t.level, status(t.status), short(t.executedAt), dash(t.lots) && h`<span>${t.lots.split(/,\s*/).map(l => [tag(l), ' '])}</span>`]), 'tests', order), !L.length && h`<p class="muted">Aucun test avec ces filtres.</p>`];
  }
  function test(P, id) {
    const t = P.tests.find(x => x.id === id); if (!t) return missing(); const used = P.usedBy[id] || [];
    return record('Tests', '#tests', t, status(t.status), h`${t.proof ? h`<section><h2>Preuve</h2>${text(P, t.proof, id)}</section>` : h`<section><h2>Preuve</h2><p class="muted">Ce test n’a pas encore de preuve d’exécution enregistrée ici.</p></section>`}${t.notes ? h`<section><h2>Notes</h2>${text(P, t.notes, id)}</section>` : ''}${comments(P, t)}${journal('registers/tests/items/' + id)}`,
      kv([['Statut', status(t.status)], ['Niveau', t.level], ['Critère', dash(t.criteria) && linked(P, t.criteria)], ['Lot', dash(t.lots)], ['Écrit le', long(t.implementedAt)], ['Exécuté le', long(t.executedAt)], ['Résultat', t.result], ['Utilisé par', refs(P, used)]]), originPanel(P, [[id, 'tests', t.originalRow]]));
  }
  const record = (list, href, it, st, body, side, orig) => [h`<nav class="crumbs" aria-label="Fil d’Ariane"><a href="${href}">${list}</a>${ic('chev', 13)}<span>${it.id}</span><span class="grow"></span>${btn('Copier le lien', 'copy-link', 'link')}</nav>`, h`<div class="fiche"><div class="col" style="gap:26px"><h1 style="overflow-wrap:anywhere">${it.title}</h1>${body}</div><div class="col" style="gap:14px"><div class="side-panel">${side}</div>${orig}</div></div>`];

  // ---------- risks
  const level = v => h`<span class="mt-level" data-level="${v >= 9 ? 'max' : v >= 6 ? 'high' : ''}">${v}</span>`;
  function risks(P, S) {
    const cell = S.riskCell, order = sorter(S, 'risques', [r => r.title, r => r.mitigation, r => rank(r.status), r => r.level]), L = order.rows(P.risks.filter(r => (!cell || `${r.probability}-${r.impact}` === cell) && within(P, S, 'risques')(r)).sort((a, b) => b.level - a.level || a.order - b.order)), hi = P.risks.filter(r => r.level >= 6 && r.status !== 'ferme').length;
    const c = (p, i) => { const k = P.risks.filter(r => r.probability === p && r.impact === i).length, cls = p * i >= 9 ? 'mx' : p * i >= 6 ? 'hi' : ''; return k ? h`<a href="#" class="${cls}" role="button" data-set="riskCell" data-value="${cell === `${p}-${i}` ? '' : `${p}-${i}`}" aria-label="${n(k, 'risque')}, probabilité ${p}, impact ${i}"${cell === `${p}-${i}` ? new Raw(' style="outline:2px solid var(--ink);outline-offset:1px"') : ''}>${k}</a>` : h`<b class="${cls}" aria-hidden="true"></b>`; };
    return [head('Risques', `${n(P.risks.filter(r => r.status !== 'ferme').length, 'risque ouvert', 'risques ouverts')}, dont ${hi} de niveau élevé`, S.canSave && btn('Exporter en CSV', 'csv-risks', 'dl')), filterBar(P, S, 'risques'),
      h`<div class="two"><div class="col" style="gap:10px">${table(['Risque', 'Mesure prévue', 'Statut', 'Niveau'], L.map(r => [h`<a href="#r-${r.id}">${r.title}</a><br><span class="mt-meta">${r.id}</span>`, h`<span>${linked(P, r.mitigation)}</span>`, status(r.status), level(r.level)]), 'risks', order)}<p class="mt-meta">${n(L.length, 'ligne affichée', 'lignes affichées')} sur ${P.risks.length}${cell ? h` <button type="button" class="mt-button" style="margin-left:8px" data-set="riskCell" data-value="">Tout afficher</button>` : ''}</p></div>
      <div class="col">${panel('Probabilité et impact', h`<div class="matrix">${[3, 2, 1].map(p => h`<span>${['', 'Rare', 'Possible', 'Probable'][p]}</span>${[1, 2, 3].map(i => c(p, i))}`)}<span></span><span class="c">Faible</span><span class="c">Moyen</span><span class="c">Fort</span></div><div style="height:10px"></div>`)}<div class="side-panel"><h2 style="margin-bottom:6px">Niveau</h2><p class="muted">Probabilité multipliée par l’impact, de 1 à 9. À partir de 6, le risque est élevé. Le calcul est automatique.</p></div></div></div>`];
  }
  function risk(P, id) {
    const r = P.risks.find(x => x.id === id); if (!r) return missing();
    return record('Risques', '#risques', r, '', h`<section><h2>Mesure prévue</h2>${text(P, r.mitigation, id)}</section>${r.notes ? h`<section><h2>Notes</h2>${text(P, r.notes, id)}</section>` : ''}${comments(P, r)}${journal('registers/risks/items/' + id)}`,
      kv([['Niveau', level(r.level)], ['Probabilité', `${r.probability} sur 3`], ['Impact', `${r.impact} sur 3`], ['Statut', status(r.status)], ['Responsable', r.ownerRole], ['Liens', refs(P, r.links)]]), originPanel(P, [[id, 'risques', r.originalRow]]));
  }

  // ---------- reports: the same blocks feed the page, the copied text and the PDF
  function reportList(P) {
    const L = [['jour', 'Aujourd’hui', long(P.today)], ['7j', '7 derniers jours', `${short(addDays(P.today, -6))} au ${short(P.today)}`], ['complet', 'Rapport complet', 'Depuis le début du projet']];
    const first = P.history.length ? isoDay(toDate(P.history[P.history.length - 1].at)) : P.today;
    for (let a = addDays(P.today, -((toDate(P.today).getDay() + 6) % 7)), i = 0; addDays(a, 6) >= first && i < 60; a = addDays(a, -7), i++) if (P.history.some(x => { const d = isoDay(toDate(x.at)); return d >= a && d <= addDays(a, 6); })) L.push([a, `Semaine du ${fmt(a, { day: 'numeric', month: 'long' })}`, `${short(a)} au ${short(addDays(a, 6))}`]);
    return L;
  }
  function report(P, k) {
    const week = isDay(k), a = week ? k : k === 'jour' ? P.today : k === '7j' ? addDays(P.today, -6) : '', b = week ? addDays(k, 6) : P.today;
    const ev = P.history.filter(x => { const d = isoDay(toDate(x.at)); return (!a || d >= a) && d <= b; }).reverse(), of = kind => ev.filter(x => x.kind === kind).map(x => x.text);
    const full = k === 'complet', past = week && b < P.today, B = [['t', full ? 'Rapport complet' : k === 'jour' ? 'Rapport du jour' : k === '7j' ? 'Rapport des 7 derniers jours' : 'Rapport de la semaine'], ['s', full ? `Projet ${P.meta.project || ''}, au ${long(P.today)}` : a === b ? cap(fmt(a, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) : `Du ${long(a)} au ${long(b)}`]];
    if (!past) B.push(['line'], ['p', `Avancement : ${P.percent} %. ${P.totals.done} Stories terminées sur ${P.totals.features}. Epic ${P.current.order} sur ${P.missions.length} en cours : ${P.current.title}.`]);
    const sec = (t, l) => { if (l.length) { B.push(['h', t]); l.forEach(x => B.push(['li', x])); } };
    if (full) sec('Epics terminés', P.missions.filter(m => m.done).map(m => `Epic ${m.order}, ${m.title} (${range(m.realStart, m.realEnd)}) : ${m.objective}`));
    else { sec('Réalisé', of('terminee')); sec('Validé', of('validee')); sec('Décidé', of('decision')); sec('Blocages', ev.filter(x => x.kind === 'bloquee' || x.kind === 'debloquee').map(x => x.text)); if (!ev.length) B.push(['p', 'Aucun événement enregistré sur cette période.']); }
    if (past) return B;
    sec('En cours', P.features.filter(f => !f.isBlocked && (f.status === 'en_cours' || f.status === 'a_valider')).flatMap(f => [`${f.title} : ${f.tasks.length ? `${n(f.tasksDone, 'sous-tâche terminée', 'sous-tâches terminées')} sur ${f.tasks.length}` : STATUS[f.state][0].toLowerCase()}`, ...f.tasks.filter(t => !t.done).map(t => `${t.title} : ${STATUS[t.state][0].toLowerCase()}`)]));
    if (full) sec('Epics à venir', P.missions.filter(m => !m.done && !m.active).map(m => `Epic ${m.order}, ${m.title} : ${m.targetEnd ? out(missionDate(m)).replace(/<[^>]+>/g, '').replace(/^A/, 'a') : 'à planifier'}${m.waiting ? ` (${m.waiting.charAt(0).toLowerCase() + m.waiting.slice(1)})` : ''}`));
    else sec('Prochaines étapes', P.features.filter(f => f.state === 'a_faire' || f.state === 'prete').slice(0, 3).map(f => `${f.title}${f.targetEnd ? `, avant le ${short(f.targetEnd)}` : ', à planifier'}`));
    const weekly = week || k === '7j', dues = L => L.map(d => `${d.title} (${[d.type, d.sub].filter(Boolean).join(', ')}), ${d.day === P.today ? 'aujourd’hui' : `${d.late ? 'prévu le' : 'avant le'} ${short(d.day)}`}`);
    if (weekly) { sec('En retard', dues(P.week.late)); sec('À faire d’ici sept jours', dues(P.week.due)); }
    const lateD = weekly ? [] : P.decisions.filter(d => d.late), todayD = weekly ? [] : P.decisions.filter(d => d.today), names = l => l.map(d => `${d.actionTitle || d.title} (${d.id})`).join(', ');
    sec('Points d’attention', [...P.blockers.map(x => `${x.label}. ${holds(x)}.`), lateD.length ? `${n(lateD.length, 'décision ou action', 'décisions ou actions')} en retard : ${names(lateD)}.` : '', todayD.length ? `${n(todayD.length, 'décision ou action prévue', 'décisions ou actions prévues')} pour aujourd’hui : ${names(todayD)}.` : ''].filter(Boolean));
    if (weekly || full) B.push(['h', 'Rythme'], ['p', paceText(P)]);
    if (full) sec('Portes', P.gates.map(g => `${g.id}, ${g.title.charAt(0).toLowerCase() + g.title.slice(1)} : ${STATUS[g.state][0].toLowerCase()}, ${g.filled} sur ${g.total}${g.state !== 'franchie' && g.targetDate ? `, prévue le ${short(g.targetDate)}` : ''}`));
    return B;
  }
  function reports(P, S) {
    const L = reportList(P), k = L.some(x => x[0] === S.report) ? S.report : '7j', B = report(P, k), o = []; let li = [];
    const flush = () => { if (li.length) o.push(h`<ul>${li.map(x => h`<li>${x}</li>`)}</ul>`); li = []; };
    for (const [t, s] of B) { if (t === 'li') { li.push(s); continue; } flush(); o.push(t === 't' ? h`<h1>${s}</h1>` : t === 's' ? h`<p class="muted">${s}</p>` : t === 'line' ? missionLine(P) : t === 'h' ? h`<h2>${s}</h2>` : h`<p>${s}</p>`); } flush();
    return [head('Rapports', 'Préparés à partir des données du projet', btn('Copier le texte', 'copy-report', 'copy'), S.canSave && btn('Exporter en PDF', 'pdf-report', 'dl', true)), h`<div class="two" style="grid-template-columns:${S.wide ? 'minmax(0,270px) minmax(0,1fr)' : 'minmax(0,1fr)'}"><div class="mt-panel pick">${L.map(([id, t, s]) => h`<button type="button" data-set="report" data-value="${id}" aria-pressed="${String(id === k)}">${t}<span>${s}</span></button>`)}</div><article class="mt-panel paper">${o}</article></div>`];
  }

  // ---------- sign-in and access list
  const PROVIDER = { github: 'GitHub', google: 'Google' };
  const choices = providers => h`<div class="row wrap signin">${providers.map((p, i) => h`<button type="button" class="mt-button" data-act="signin" data-value="${p}"${i ? '' : new Raw(' data-main')}>Continuer avec ${PROVIDER[p]}</button>`)}</div>`;
  const signin = (providers, why) => state('lock', why === 'expired' ? 'Reconnectez-vous pour continuer' : 'Connectez-vous pour voir le projet', why === 'expired' ? 'Pour votre sécurité, une nouvelle connexion est demandée tous les 30 jours.' : why === 'failed' ? 'La connexion n’a pas abouti. Réessayez, avec l’adresse e-mail autorisée par le propriétaire du projet.' : 'Le projet est réservé aux personnes autorisées par son propriétaire. Aucun mot de passe n’est demandé ici.',
    choices(providers));
  const denied = (email, providers) => state('lock', 'Votre adresse n’est pas autorisée', email ? h`Vous êtes connecté avec ${email}. Demandez au propriétaire du projet d’autoriser cette adresse, ou changez de compte.` : 'Demandez au propriétaire du projet d’autoriser l’adresse e-mail de votre compte, ou utilisez un autre compte.', email ? btn('Changer de compte', 'signout', 'user', true) : choices(providers));
  const came = m => m.seenAt && Date.parse(m.seenAt) > Date.parse(m.addedAt); // signed in since the address was added
  const mails = m => h`<div><div>${m.invitedAt ? h`Invitation envoyée le ${stamp(m.invitedAt)}` : m.inviteFailed ? 'Invitation non envoyée' : h`<span class="muted">Pas d’invitation</span>`}</div><div>${m.welcomedAt ? h`Guide envoyé le ${stamp(m.welcomedAt)}` : m.welcomeFailed ? 'Guide non envoyé' : h`<span class="muted">${came(m) ? 'Pas de guide' : 'Guide à la première connexion'}</span>`}</div></div>`;
  function access(S) {
    const l = S.members;
    return [head('Accès', 'Les personnes de cette liste peuvent consulter le projet. Aucune ne peut le modifier.', btn('Recevoir l’e-mail de bienvenue en essai', 'welcome-sample', 'doc')),
      h`<form id="invite" class="mt-panel invite"><div class="mt-field"><label for="address">Adresse e-mail à autoriser</label><input id="address" type="email" value="${S.address || ''}" required maxlength="254" autocomplete="off" aria-describedby="address-help"></div><button class="mt-button" data-main${S.busy ? new Raw(' disabled') : ''}>Autoriser</button><p id="address-help" class="mt-meta">Celle du compte GitHub ou Google de la personne. Elle reçoit aussitôt une invitation avec le lien et les étapes pour se connecter, puis un guide après sa première connexion.</p></form>`,
      S.accessError ? h`<div class="note" role="alert">${ic('risk')}<span>${S.accessError}</span></div>` : '',
      !l ? h`<p class="muted" role="status">${S.accessError ? '' : 'Chargement de la liste…'}</p>` : table(['Adresse', 'Droit', 'Autorisée le', 'Dernière connexion', 'E-mails', 'Action'], l.map(m => [h`<span class="txt">${m.email}</span>`, m.owner ? 'Propriétaire' : 'Consultation', long(m.addedAt), m.seenAt ? stamp(m.seenAt) : 'Jamais', m.owner ? h`<span class="muted">Essai seulement</span>` : mails(m), m.owner ? h`<span class="muted">Toujours autorisée</span>`
        : h`<div class="acts">${came(m) || S.removing === m.email ? '' : h`<button type="button" class="mt-button" data-act="access-invite" data-value="${m.email}"${S.busy ? new Raw(' disabled') : ''}>${m.invitedAt ? 'Renvoyer l’invitation' : 'Envoyer l’invitation'}</button>`}<button type="button" class="mt-button" data-act="${S.removing === m.email ? 'access-remove' : 'access-ask'}" data-value="${m.email}"${S.busy ? new Raw(' disabled') : ''}>${S.removing === m.email ? 'Confirmer le retrait' : 'Retirer'}</button></div>`]))];
  }

  const missing = () => [head('Page introuvable', 'Cet élément n’existe pas ou plus.'), h`<p><a href="#tableau">Revenir au tableau de bord</a></p>`];
  const state = (icon, title, sub, act) => h`<div class="center"><div class="mt-state">${ic(icon, 28)}<strong>${title}</strong><span class="muted" style="max-width:44ch">${sub}</span>${act || ''}</div></div>`;
  const originalRow = (O, id, row_) => { if (!O) return null; const r = (O.rows || {})[row_] || Object.values(O.rows || {}).find(x => x[0] === id); return r ? kv(O.columns.map((c, i) => [c, r[i] ? h`<span class="txt">${r[i]}</span>` : h`<span class="muted">vide</span>`])) : null; };

  window.VIEWS = { lotsPage, lot, rules, glossary, within, period, h, raw: s => new Raw(s), out, esc, ic, glyph, status, dashboard, week, day, changes, roadmap, gantt, features, filtered, feature, history, decisions, gates, tests, test, risks, risk, reports, report, reportList, state, btn, signin, denied, access, originalRow, inPeriod, HT, FTABS, DT, TT, lots, proofsShort, short, long, stamp, featureDate, missionDate, range };
})();
