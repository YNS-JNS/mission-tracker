// Mission Tracker, app: navigation, search, theme, sign-in and rendering. The page never changes the project.
// The access list is the only thing it can change, for the owner only: the database decides, not this file.
(function () {
  'use strict';
  const { build, search, isoDay } = window.MODEL, V = window.VIEWS, { h, out, ic, status, state, btn } = V, raw_ = V.raw, $ = id => document.getElementById(id);
  const NAV = [['dash', 'Tableau de bord', 'tableau'], ['week', 'Cette semaine', 'semaine'], ['road', 'Roadmap', 'roadmap'], ['gantt', 'Chronologie', 'gantt'], ['list', 'Backlog', 'fonctionnalites'], ['lot', 'Lots', 'lots'], ['hist', 'Activité', 'historique'], ['doc', 'Rapports', 'comptes-rendus']];
  const REG = [['dec', 'Décisions et actions', 'decisions'], ['gate', 'Portes', 'portes'], ['test', 'Tests', 'tests'], ['risk', 'Risques', 'risques'], ['rules', 'Règles du projet', 'regles'], ['code', 'Codes et acronymes', 'codes']];
  const SOURCE = window.SOURCE, ACCESS = ['lock', 'Accès', 'acces'], DAY = ['today', 'Aujourd’hui', 'aujourdhui']; // DAY and ACCESS: owner only
  const wide = matchMedia('(min-width:761px)'), phone = matchMedia('(max-width:760px)');
  const S = { featView: 'tableau', featTab: 'toutes', filters: {}, regs: {}, sort: {}, kanOpen: new Set(), open: new Set(), ganttView: 'missions', ganttRange: phone.matches ? '3-semaines' : 'tout', histTab: 'tout', histPeriod: 'tout', decTab: 'a-traiter', testTab: 'tous', riskCell: '', report: '7j', canSave: true, wide: wide.matches };
  let raw = null, P = null, problem = '', who = '', stale = false, timer = 0, originals = {}, opened = false;

  // ---------- navigation
  const route = () => { const x = location.hash.slice(1) || 'tableau', d = /^(f|d|g|t|r|l|c|mission)-(.+)$/.exec(x); return d ? { page: { f: 'fonctionnalites', d: 'decisions', g: 'portes', t: 'tests', r: 'risques', l: 'lots', c: 'codes', mission: 'roadmap' }[d[1]], kind: d[1], id: d[2] } : { page: x, kind: '', id: '' }; };
  const light = () => document.documentElement.dataset.look === 'light';
  const link = ([i, l, p], on, n) => h`<a href="#${p}"${on ? raw_(' aria-current="page"') : ''}>${ic(i)}<span>${l}</span>${n ? h`<b>${n}</b>` : ''}</a>`;
  const owner = () => !!(P && SOURCE.account && SOURCE.account.owner);
  const account = () => { const a = P && SOURCE.account; return [owner() && link(ACCESS, route().page === 'acces'), h`<div class="row who">${ic('user')}<span class="cut">${a ? a.email : 'Consultation seule'}</span></div>`, a && h`<button type="button" data-act="signout">${ic('back')}Se déconnecter</button>`]; };
  function chrome() {
    const r = route().page, open = P ? P.decisions.filter(d => d.open).length : 0, themeB = h`<button type="button" data-act="theme">${ic(light() ? 'moon' : 'sun')}${light() ? 'Thème sombre' : 'Thème clair'}</button>`;
    const regs = REG.map(x => link(x, r === x[2], x[2] === 'decisions' ? open : 0));
    $('side').innerHTML = out(h`<div class="brand"><strong>Mission Tracker</strong><span class="mt-meta">Projet ${P && P.meta.project || ''}</span></div><button type="button" class="searchbtn" data-act="search">${ic('search', 17)}<span>Rechercher</span><kbd>Ctrl K</kbd></button>${owner() && link(DAY, r === DAY[2])}${NAV.map(x => link(x, r === x[2]))}<div class="navh">Registres</div>${regs}<div class="grow"></div>${account()}${themeB}`);
    const b = [['dash', 'Tableau', 'tableau'], ['road', 'Roadmap', 'roadmap'], ['gantt', 'Chronologie', 'gantt'], ['dec', 'À traiter', 'decisions']], inB = b.some(x => x[2] === r);
    $('morenav').innerHTML = out([owner() && link(DAY, r === DAY[2]), NAV.filter(x => !b.some(y => y[2] === x[2])).map(x => link(x, r === x[2])), h`<div class="navh">Registres</div>`, regs, h`<div class="navh">Affichage</div>`, account(), themeB]);
    $('bottom').innerHTML = out([b.map(([i, l, p]) => h`<a href="#${p}"${p === r ? raw_(' aria-current="page"') : ''}>${ic(i, 21)}${l}</a>`), h`<button type="button" data-act="more"${inB ? '' : raw_(' aria-current="page"')}>${ic('menu', 21)}Plus</button>`]);
  }

  // ---------- motion: short, only after something the reader did, never when live data arrives
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const move_ = (el, frames, duration) => { if (el && !calm.matches) el.animate(frames, { duration, easing: 'cubic-bezier(.2,.7,.3,1)' }); };
  const settle = el => move_(el, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 170);
  /** Going to another page: it glides in from below for what comes later in the menu, from above for what comes before, and the
   *  mark of the menu slides along to its new place. The browser fades a picture of the old page, so the new one is ready at once. */
  const place = r => [DAY, ...NAV, ...REG, ACCESS].findIndex(x => x[2] === r.page) * 2 + (r.kind ? 1 : 0);
  function glide(from, to, draw) {
    if (calm.matches || !document.startViewTransition) { draw(); settle($('main')); return; }
    const mark = () => $('side').querySelector('[aria-current]'), top = () => mark()?.getBoundingClientRect().top;
    document.documentElement.dataset.go = place(to) < place(from) ? 'back' : 'next';
    document.startViewTransition(() => {
      const was = top(); draw(); const by = was - top();
      if (by) mark().animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)', pseudoElement: '::before' });
    }).ready.catch(() => { /* a hidden tab, or another page asked meanwhile: nothing to animate */ });
  }
  const LISTS = '#main .scroll,#main .kan,#main .gantt,#main .reg,#main .paper';

  // ---------- rendering
  function page() {
    const r = route();
    if (r.kind === 'f') return V.feature(P, r.id); if (r.kind === 't') return V.test(P, r.id); if (r.kind === 'r') return V.risk(P, r.id); if (r.kind === 'l') return V.lot(P, r.id);
    const views = { tableau: () => V.dashboard(P), semaine: () => V.week(P), roadmap: () => V.roadmap(P, S), gantt: () => V.gantt(P, S), fonctionnalites: () => V.features(P, S), lots: () => V.lotsPage(P, S), regles: () => V.rules(P), codes: () => V.glossary(P, S, r.id), historique: () => V.history(P, S), 'comptes-rendus': () => V.reports(P, S), decisions: () => V.decisions(P, S, r.id), portes: () => V.gates(P, S, r.id), tests: () => V.tests(P, S), risques: () => V.risks(P, S), ...(owner() ? { acces: () => V.access(S), aujourdhui: () => V.day(P) } : {}) };
    return (views[r.page] || views.tableau)();
  }
  function render(keep) {
    chrome();
    const main = $('main'), f = document.activeElement, id = keep && f && main.contains(f) && f.id, sel = id && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null;
    const key = f && main.contains(f) && f.dataset && f.dataset.set ? [f.dataset.set, f.dataset.value] : null, x = keep && $('gs') ? $('gs').scrollLeft : null;
    const openO = keep ? [...main.querySelectorAll('details.orig[open]')].map(d => [...main.querySelectorAll('details.orig')].indexOf(d)) : [];
    if (!P) { if (problem) main.innerHTML = out(problem === 'empty' ? state('doc', 'Aucune donnée pour l’instant', 'Le projet apparaît ici dès que ses Epics sont enregistrés.') : problem === 'signin' ? V.signin(SOURCE.providers, who) : problem === 'denied' ? V.denied(who, SOURCE.providers) : state('risk', 'Les données ne se chargent pas', 'Le projet n’est pas touché. Vérifiez votre connexion, puis réessayez dans un instant.', btn('Réessayer', 'retry'))); return; }
    S.wide = wide.matches; 
    main.innerHTML = out(page()); CODES.decorate(main, P);
    openO.forEach(i => { const d = main.querySelectorAll('details.orig')[i]; if (d) d.open = true; });
    if (id && $(id)) { $(id).focus({ preventScroll: true }); if (sel && sel[0] != null) try { $(id).setSelectionRange(...sel); } catch (e) { /* not a text field */ } }
    else if (key) { const el = [...main.querySelectorAll(`[data-set="${key[0]}"]`)].find(e => e.dataset.value === key[1]); if (el) el.focus({ preventScroll: true }); }
    const gs = $('gs'); if (gs) { if (x != null) gs.scrollLeft = x; else { const now = gs.querySelector('.now'); gs.scrollLeft = Math.max(0, now.offsetLeft - gs.clientWidth * (S.ganttRange === 'tout' ? .4 : .25)); } }
    offline();
  }
  function offline() { const o = $('offline'), show = !!P && (stale || navigator.onLine === false); o.hidden = !show; if (show) o.innerHTML = out(h`${ic('off', 17)}<span>Dernière version connue, données du ${V.stamp(P.updatedAt)}. La page se met à jour dès le retour du réseau.</span>`); }
  let queued = 0;
  function update() { // several snapshots can land together: one calculation, one render
    if (queued) return; queued = requestAnimationFrame(() => {
      queued = 0; if (!raw) return;
      if (!Object.keys(raw.missions || {}).length) { P = null; problem = 'empty'; render(); return; }
      const first = !P; P = build(raw); problem = '';
      if (first && !opened) { opened = true; const c = P.current; if (c) S.open.add(c.order); enter(true); } else render(true);
    });
  }
  /** A new address: open what it names, go back to the top. */
  let last = null; // the page shown before
  function enter(first) {
    const r = route(), from = last; last = r; CODES.hide(); if (r.kind === 'c') S.regs.codes = {}; if (r.kind === 'mission') S.open.add(+r.id);
    if (r.kind === 'd' && P) { const d = P.decisions.find(x => x.id === r.id); if (d && !V.DT.find(t => t[0] === S.decTab)[2](d)) S.decTab = 'toutes'; if (d && !V.within(P, S, 'decisions')(d)) S.regs.decisions = {}; }
    const list = r.kind === 'd' && document.querySelector('.dec') && innerWidth > 999, y = scrollY;
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    const same = from && from.page === r.page && ['g', 'mission'].includes(r.kind);
    if (first || list || same) { show(r, first, list, y); settle(first ? $('main') : list ? document.querySelector('.sticky') : null); } else glide(from || r, r, () => { if (P) show(r, first, list, y); });
    if (first) move_(document.querySelector('.score .mt-line'), [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], 600);
    if (r.page === 'acces' && owner()) members();
    const all = [...NAV, ...REG, ...(owner() ? [DAY, ACCESS] : [])].find(x => x[2] === r.page); document.title = (all ? all[1] + ', ' : '') + 'Mission Tracker';
  }
  function show(r, first, list, y) {
    render(list);
    if (r.kind === 'mission' && $(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView({ block: 'start' });
    else if (list || (r.kind === 'g' && !first)) scrollTo(0, y); else if (!first) { scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
  }

  // ---------- access list, owner only
  const mailCause = e => ({ mail_not_configured: 'Les réglages MAIL_USER et MAIL_PASSWORD manquent ou sont mal recopiés dans Supabase.', mail_login_refused: 'Gmail refuse l’adresse ou le mot de passe d’application.' }[e.reason] || 'Réessayez dans quelques minutes.');
  // The access stands even when its message fails: the list says so and offers to send it again.
  async function invite(address) {
    try { const r = await SOURCE.access.invite(address); return r && r.sent ? 'Invitation envoyée.' : 'Une invitation vient déjà de partir. Attendez une minute.'; } catch (e) { return 'L’invitation n’est pas partie. ' + mailCause(e); }
  }
  async function members(change, done) {
    S.busy = !!change; S.accessError = ''; if (change) render(true);
    try { const said = change && await change(); S.members = await SOURCE.access.list(); S.removing = ''; if (done) { toast(done + (said ? ' ' + said : '')); S.address = ''; } }
    catch (e) { S.accessError = e && e.code === '23514' ? 'Cette adresse e-mail n’est pas valide.' : 'La liste n’a pas pu être mise à jour. Vérifiez votre connexion, puis réessayez.'; }
    S.busy = false; if (P && route().page === 'acces') render(true);
  }
  document.addEventListener('submit', e => { if (e.target.id !== 'invite') return; e.preventDefault(); const a = $('address').value.trim(); if (a) { S.address = a; members(async () => { await SOURCE.access.add(a); return invite(a); }, 'Adresse autorisée.'); } });

  // ---------- actions
  let toastT; const toast = s => { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); };
  async function copy(s, ok) { try { await navigator.clipboard.writeText(s); toast(ok); } catch (e) { toast('La copie est bloquée par le navigateur.'); } }
  function download(f) { const u = URL.createObjectURL(f.data instanceof Blob ? f.data : new Blob([f.data])), a = document.createElement('a'); a.href = u; a.download = f.filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000); }
  async function save(make, what) { try { toast('Préparation du fichier…'); const f = await make(); download(f); toast(`${what} enregistré.`); } catch (e) { toast(`Le ${what} n’a pas pu être enregistré.`); } }
  const ACT = {
    search: openSearch, more: () => $('more').showModal(), close: el => el.closest('dialog').close(), retry: () => { problem = ''; $('main').innerHTML = '<div class="skel" role="status" aria-label="Chargement du projet"><i></i><i></i><i></i></div>'; start(); },
    theme: () => { if (light()) delete document.documentElement.dataset.look; else document.documentElement.dataset.look = 'light'; try { localStorage.setItem('mt2-look', light() ? 'light' : 'dark'); } catch (e) { /* private browsing */ } chrome(); },
    signin: async el => { el.disabled = true; try { await SOURCE.signIn(el.dataset.value); } catch (e) { el.disabled = false; toast('La connexion ne démarre pas. Réessayez dans un instant.'); } },
    signout: async () => { try { await SOURCE.signOut(); } catch (e) { /* the session is dropped here in any case */ } location.replace(location.pathname); },
    'welcome-sample': async el => { el.disabled = true; try { const r = await SOURCE.welcomeSample(); toast(r && r.sent ? 'E-mail d’essai envoyé à votre adresse.' : 'Un essai vient déjà de partir. Attendez une minute.'); } catch (e) { toast('L’e-mail n’est pas parti. ' + mailCause(e)); } el.disabled = false; if (route().page === 'acces') members(); },
    'access-invite': el => members(async () => toast(await invite(el.dataset.value))),
    'access-ask': el => { S.removing = el.dataset.value; render(true); }, 'access-remove': el => members(() => SOURCE.access.remove(el.dataset.value), 'Accès retiré.'),
    fold: () => { const all = P.missions.every(m => S.open.has(m.order)); S.open = new Set(all ? [] : P.missions.map(m => m.order)); render(true); },
    kan: el => { const k = el.dataset.value; S.kanOpen.has(k) ? S.kanOpen.delete(k) : S.kanOpen.add(k); render(true); },
    ...Object.fromEntries(['decisions', 'portes', 'tests', 'risques', 'codes'].map(p => ['clear-' + p, () => { S.regs[p] = {}; render(true); }])),
    sort: el => { const [p, i] = el.dataset.value.split(':'), was = S.sort[p] || {}; S.sort[p] = was.col !== +i ? { col: +i } : was.down ? {} : { col: +i, down: true }; render(true); }, // up, down, then the usual order
    'clear-filters': () => { S.filters = {}; S.featTab = 'toutes'; render(true); },
    'copy-link': () => copy(location.href, 'Lien copié.'), 'copy-report': () => copy(EXPORTS.text(P, V.report(P, S.report)), 'Rapport copié.'),
    'pdf-report': () => save(() => EXPORTS.pdf('report', P, S), 'PDF'), 'pdf-roadmap': () => save(() => EXPORTS.pdf('roadmap', P, S), 'PDF'),
  };
  let unfolding = null; // the panel that the reader is opening: the ones that a refresh opens again do not move
  document.addEventListener('click', e => {
    const fold = e.target.closest('summary'); unfolding = fold && !fold.parentNode.open ? fold.parentNode : null;
    const s = e.target.closest('[data-set]'); if (s) { e.preventDefault(); S[s.dataset.set] = s.dataset.value; render(true); document.querySelectorAll(LISTS).forEach(settle); return; }
    const a = e.target.closest('[data-act]'); if (a) { const k = a.dataset.act; if (k.startsWith('csv-')) save(() => EXPORTS.csv(k.slice(4), P, S), 'CSV'); else ACT[k](a); return; }
    if (e.target.matches('dialog')) e.target.close();
    const l = e.target.closest('a[href^="#"]'); if (l && l.getAttribute('href') === location.hash) { document.querySelectorAll('dialog[open]').forEach(d => d.close()); const m = /^#mission-(\d+)$/.exec(location.hash); if (m) { S.open.add(+m[1]); render(true); } }
  });
  document.addEventListener('input', e => { if (e.target.id === 'address') S.address = e.target.value; const reg = e.target.dataset && e.target.dataset.reg; if (reg) { const [p, f] = reg.split(':'); S.regs[p] = { ...S.regs[p], [f]: e.target.value }; render(true); return; } const k = e.target.dataset && e.target.dataset.filter; if (!k) return; if (k === 'histPeriod') S.histPeriod = e.target.value; else S.filters[k] = e.target.value; render(true); });
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
    if (e.key === ' ' && e.target.matches('a[role=button]')) { e.preventDefault(); e.target.click(); }
  });
  document.addEventListener('toggle', e => {
    const d = e.target; if (!(d instanceof HTMLDetailsElement)) return;
    if (d === unfolding && d.open) { unfolding = null; [...d.children].slice(1).forEach(settle); }
    if (d.dataset.mis) { const m = +d.dataset.mis; d.open ? S.open.add(m) : S.open.delete(m); const b = document.querySelector('[data-act=fold]'); if (b) b.textContent = P.missions.every(x => S.open.has(x.order)) ? 'Tout replier' : 'Tout déplier'; }
    if (d.dataset.orig && d.open) showOriginal(d);
    if (d.dataset.changes && d.open) showChanges(d);
  }, true);
  async function showChanges(d) { // asked again each time: the item may have changed since
    const box = d.querySelector('.orig-body');
    try { const r = await SOURCE.changes(d.dataset.changes); box.innerHTML = out(V.changes(P, r)); CODES.decorate(box, P); box.classList.remove('muted'); } catch (e) { box.textContent = 'Les modifications ne se chargent pas. Refermez puis rouvrez pour réessayer.'; }
  }
  async function showOriginal(d) { // the copy of the sheet is read only when someone opens a row
    const k = (P.meta.finalCopy ? 'final-' : '') + d.dataset.orig, box = d.querySelector('.orig-body');
    try { if (!originals[k]) originals[k] = await SOURCE.original(k); const r = V.originalRow(originals[k], d.dataset.id, d.dataset.row); box.innerHTML = r ? out(r) : 'Cette ligne n’est pas dans la copie du classeur.'; box.classList.toggle('muted', !r); } catch (e) { box.textContent = 'La ligne ne se charge pas. Refermez puis rouvrez pour réessayer.'; }
  }

  // ---------- search
  let hits = [], pick = 0; const GROUP = 6;
  function openSearch() { if (!P) return; $('more').open && $('more').close(); if (!$('search').open) $('search').showModal(); $('q').select(); $('q').focus(); find(); }
  function find() {
    const q = $('q').value.trim(), found = q ? search(P, q) : [], g = new Map(); found.forEach(x => { g.has(x.kind) || g.set(x.kind, []); g.get(x.kind).push(x); });
    hits = []; pick = 0;
    $('hits').innerHTML = out(!q ? h`<p class="muted" style="padding:14px">Cherchez dans les Epics, les Stories, les sous-tâches, les décisions, les portes, les tests, les risques, les codes et l’activité.</p>` : !found.length ? h`<p class="muted" style="padding:14px">Aucun résultat pour « ${q} ». Essayez un autre mot ou un identifiant.</p>` : [...g].map(([k, l]) => h`<h3>${k}${l.length > GROUP ? `, ${GROUP} premiers sur ${l.length}` : ''}</h3>${l.slice(0, GROUP).map(x => { hits.push(x); return h`<a href="${x.href}" role="option" id="hit-${hits.length - 1}" aria-selected="${String(hits.length === 1)}">${ic(x.icon)}<span class="grow"><span class="mt-title" style="display:block">${x.title}</span><span class="mt-meta">${x.sub}</span></span>${x.state ? status(x.state) : ''}</a>`; })}`));
    $('q').setAttribute('aria-activedescendant', hits.length ? 'hit-0' : ''); $('hits').scrollTop = 0;
  }
  const move = d => { if (!hits.length) return; $('hit-' + pick).setAttribute('aria-selected', 'false'); pick = (pick + d + hits.length) % hits.length; const el = $('hit-' + pick); el.setAttribute('aria-selected', 'true'); el.scrollIntoView({ block: 'nearest' }); $('q').setAttribute('aria-activedescendant', 'hit-' + pick); };
  $('q').addEventListener('input', find);
  $('q').addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); } else if (e.key === 'Enter' && hits[pick]) { e.preventDefault(); $('hit-' + pick).click(); } });

  // ---------- live data
  let stop = null;
  function start() {
    if (stop) stop();
    const fail = kind => { clearTimeout(timer); if (P) { stale = true; offline(); } else { problem = kind; render(); } };
    clearTimeout(timer); timer = setTimeout(() => fail('error'), 12000);
    stop = SOURCE.subscribe(data => { clearTimeout(timer); stale = false; raw = data; update(); }, e => {
      if (!e || !['signin', 'denied'].includes(e.code)) { fail('error'); return; }
      clearTimeout(timer); raw = P = null; originals = {}; S.members = null; opened = false; $('offline').hidden = true; document.querySelectorAll('dialog[open]').forEach(d => d.close()); // nothing of the project stays on screen
      problem = e.code; who = e.code === 'denied' ? e.email || '' : e.failed ? 'failed' : e.expired ? 'expired' : ''; render();
    });
  }
  addEventListener('hashchange', () => { if (P) enter(); else chrome(); });
  addEventListener('online', offline); addEventListener('offline', offline);
  wide.addEventListener('change', () => { if (P) render(true); });
  let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (P && route().page === 'tableau') render(true); }, 200); });
  let day = isoDay(new Date()); setInterval(() => { const d = isoDay(new Date()); if (d !== day && raw) { day = d; update(); } }, 60000); // "today" moves at midnight
  document.querySelector('#top .iconbtn').innerHTML = out(ic('search', 21)); document.querySelector('#search .iconbtn').innerHTML = out(ic('x', 20)); $('qic').innerHTML = out(ic('search', 20));
  chrome(); start();
})();
