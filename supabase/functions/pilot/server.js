// Pilot server: lets one approved assistant read the project and update it, over the Model Context Protocol (MCP).
// It holds no right and no secret. Each request carries the token of the owner's sign-in; it is passed to the database, which
// verifies it and decides. See the last pilot_write in supabase/migrations/ for what can be written.
// Answers both ways of speaking MCP over HTTP: with a handshake (2025 versions) and without (2026-07-28).
const MODERN = '2026-07-28', LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'], VERSIONS = [MODERN, ...LEGACY];
const INFO = { name: 'mission-tracker', title: 'Mission Tracker', version: '1.5.0' }, META = 'io.modelcontextprotocol/';
const ORIGINS = ['https://claude.ai', 'https://claude.com']; // a browser page from anywhere else is refused
const MAX_BODY = 300_000, WAIT = 8000, PART = '[A-Za-z0-9][A-Za-z0-9._-]{0,79}';
const INSTRUCTIONS = `One project, updated only through update_project; the team reads it on a site.
Read an item with read_items just before changing it, and pass the version you read. Use try_update first when an update touches several items.
Texts are written in French, for the whole team, with the words of the site: a mission is an Epic, a feature a Story, a task a sous-tâche. Never invent a date or a proof: leave the field out. Never write a secret or a customer's data.
Nothing can be deleted, and the history cannot be corrected: write it right the first time.
The list of the day (read_days, plan_day) is private: only the owner sees it. It names work that already exists, so prepare an item with update_project first when it is missing.`;

const FIELDS = `Fields by kind of target. Days are YYYY-MM-DD; "past" days cannot be in the future; ids are lists of item ids.
- features/ID and features/ID/tasks/ID: title, status (a_faire, prete, en_cours, a_valider, terminee), priority (haute, normale), summary, description, acceptance, notes, startedAt and finishedAt (past), targetStart, targetEnd, targetSource (estimation, classeur), blocked {reason, by: ids, since}, deps and testIds (ids), lot, ownerRole, references. A feature also has sheetGap, and mission (only when it is added).
- missions/ID: title, short, size (1 to 3, only when it is added), objective, waiting, remaining, startedAt, finishedAt (past), targetStart, targetEnd, targetSource (estimation, classeur), blocked, deps.
- registers/decisions/items/ID: title, status and actionStatus (a_decider, a_realiser, en_cours, peut_attendre, decidee, realisee; status also non_arbitree), dueDate, dueText, decidedAt (past), ownerRole, lots, notes, unlocks, unlockIds, gateIds, gateText, actionTitle, actionDescription, actionNotes, actionDoneAt (past).
- registers/gates/items/ID/conditions/ID: title, status (a_remplir, en_cours, bloquee, remplie, franchie), ownerRole, notes, targetDate, actualDate (past), expectedProof, links (ids).
- registers/tests/items/ID: title, level, status (specifie, implemente, execute, reussi, echoue), lots, notes, criteria, implementedAt and executedAt (past), result, proof.
- registers/risks/items/ID: title, probability and impact (1 to 3), mitigation, ownerRole, status (ouvert, surveille, survenu, ferme), notes, links (ids).
- registers/lots/items/ID: title, plannedStart, plannedEnd, plannedText, notes. ID is the code written in the lot field of features and tasks.
- registers/rules/items/ID: title, text. Rules of the project, shown to the team.
- registers/glossary/items/ID: title (the full form), text (what it is for), context (where it is used), code, example. Explains a code or an acronym wherever it appears. ID is the code itself. For a family of codes, code is its shape, with # for a number and @ for capital letters, such as AR-#, and example is one of them. An item of the project already gives its own title: write only what is missing.
- meta/state (change only): sheet {done, total, at}, milestones: the whole list of {date, label, done}; none can be removed or renamed.
A gate is open when all its conditions are franchie, once the owner has said so; remplie only means ready.
Finished needs its date and a proof; a feature needs all its tasks finished, a mission all its features. A blocked item cannot be finished.
Work that starts (en_cours, a_valider) needs its startedAt. Reopening a finished feature or task needs a reason, given beside set: its finishedAt is then removed, and the reason stays on the item, in reopened.
A comment is given beside set, or alone, on any item but meta/state. The database dates it and keeps it in comments: it is never changed nor removed. Use it for what happened or was said; notes stays the lasting explanation.`;
const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const text = description => ({ type: 'string', description }), choice = (...values) => ({ type: 'string', enum: values });
const UPDATE = object({
  operations: { type: 'array', maxItems: 50, description: 'Changes, written all together or not at all.', items: object({
    do: choice('change', 'add'),
    target: text('for example features/RES-1 or features/RES-1/tasks/ecran'),
    version: { type: 'integer', description: 'The version given by read_items. Required for a change.' },
    set: { type: 'object', description: 'Only the fields to write. null removes a field.' },
    reason: text('Why a finished feature or task is reopened, one line in French. Only then, and required then.'),
    comment: text('A dated remark added to the item, in French, 2000 characters at most. It can be sent without set.'),
    proofs: { type: 'array', description: 'Proofs to add to those of a feature or a task.', items: object({ type: choice('pr', 'commit', 'test', 'validation'), ref: text('number of the pull request, full commit id, or short name'), date: text('YYYY-MM-DD'), note: text('one line') }, ['type', 'ref']) },
  }, ['do', 'target']) },
  event: { ...object({
    kind: choice('terminee', 'validee', 'decision', 'demarree', 'bloquee', 'debloquee'), text: text('one short line in French'),
    mission: text('mission id'), item: text('id of the item'), at: text('moment in UTC, such as 2026-01-15T09:30:00Z; now when left out'),
  }, ['kind', 'text']), description: 'The line added to the history. Required when something becomes finished, decided or met.' },
}, ['operations']);
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const KINDS = ['missions', 'features', 'tasks', 'decisions', 'conditions', 'tests', 'risks', 'lots', 'rules', 'glossary', 'history'];
export const TOOLS = [
  { name: 'read_project', title: 'Lire l’état du projet', description: 'Progress, missions, work under way, blocked items and the last events.', inputSchema: object({}), annotations: READ },
  { name: 'read_week', title: 'Lire la semaine', description: 'For the weekly message: what happened in the last seven days, what is late, what is due from today to six days later, what is under way and what is blocked.', inputSchema: object({}), annotations: READ },
  { name: 'list_items', title: 'Lister des éléments', description: 'Target, title and status of every item of one kind. For the history: the last 100 events.', inputSchema: object({ kind: choice(...KINDS), open_only: { type: 'boolean', description: 'Leave out what is finished, decided, met, passed or closed.' } }, ['kind']), annotations: READ },
  { name: 'read_items', title: 'Lire des éléments', description: 'The full content of up to 30 items, each with the version needed to change it. Targets are written as in update_project.', inputSchema: object({ targets: { type: 'array', minItems: 1, maxItems: 30, items: { type: 'string' } } }, ['targets']), annotations: READ },
  { name: 'try_update', title: 'Essayer une mise à jour', description: 'Checks an update and shows what would change, without writing anything. Same arguments as update_project.', inputSchema: UPDATE, annotations: READ },
  { name: 'update_project', title: 'Mettre à jour le projet', description: `Writes changes and their line of history in one step. If one part is refused, nothing is written.\n${FIELDS}`, inputSchema: UPDATE, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: 'read_days', title: 'Lire les listes du jour', description: 'The private list of the day, for the last eight days: each item with its title, status and note.', inputSchema: object({}), annotations: READ },
  { name: 'plan_day', title: 'Préparer la liste du jour', description: 'Writes the whole list of today or tomorrow, 5 items at most, in the order of the work. Sending it again replaces it; a past day cannot change. It changes nothing in the project. The answer names in `left` what the day before had unfinished and is not in the new list: carry it over, or tell the owner why not.', inputSchema: object({ day: text('YYYY-MM-DD, the day where the owner lives'), items: { type: 'array', maxItems: 5, items: object({ target: text('features/ID or features/ID/tasks/ID, not finished'), note: text('one short line in French: what finished means today') }, ['target']) } }, ['day', 'items']), annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
];

/** A refusal that the assistant can read and act on. */
class Refusal extends Error {}
class SignIn extends Error {}

/** Asks the database with the caller's own token. */
function database({ url, key, fetch }, token) {
  const ask = async (path, init = {}) => {
    let r, body;
    try { r = await fetch(url + '/rest/v1/' + path, { ...init, headers: { apikey: key, authorization: 'Bearer ' + token, 'content-type': 'application/json' }, signal: AbortSignal.timeout(WAIT) }); body = await r.json().catch(() => null); }
    catch { throw new Refusal(init.write ? 'The database did not answer in time. The update may have been written: read the items again before any new try.' : 'The database did not answer in time. Try again.'); }
    if (r.status === 401) throw new SignIn();
    if (!r.ok) throw new Refusal(r.status < 500 && body?.message ? [body.message, body.hint].filter(Boolean).join('. ') : `The database answered with an error (${r.status}).${init.write ? ' Read the items again before any new try.' : ''}`);
    return body;
  };
  return {
    rows: query => ask('documents?' + query),
    days: () => ask('days?select=day,items,updated_at&order=day.desc&limit=8'),
    call: (name, args = {}, write = false) => ask('rpc/' + name, { method: 'POST', body: JSON.stringify(args), write }),
  };
}

const list = map => Object.entries(map || {}), CLOSED = ['terminee', 'decidee', 'realisee', 'remplie', 'franchie', 'reussi', 'ferme'];
const work = rows => rows.flatMap(r => [{ target: 'features/' + r.id, ...r.data }, ...list(r.data.tasks).map(([id, t]) => ({ target: `features/${r.id}/tasks/${id}`, ...t }))]);
const line = ({ target, title, status, blocked, targetEnd }) => ({ target, title, status, ...(blocked && { blocked: blocked.reason }), ...(targetEnd && { targetEnd }) });
const byOrder = (a, b) => (a.data.order || 0) - (b.data.order || 0);

const RUN = {
  async read_project(_, db) {
    const [rows, events] = await Promise.all([db.rows('select=collection,id,version,data&or=(collection.in.(missions,features),and(collection.eq.meta,id.eq.state))'), db.rows('select=data&collection=eq.history&order=data->>at.desc&limit=10')]);
    const of = c => rows.filter(r => r.collection === c).sort(byOrder), features = of('features'), meta = of('meta')[0]?.data || {}; let points = 0, size = 0;
    const missions = of('missions').map(({ id, version, data: m }) => {
      const mine = features.filter(f => f.data.mission === id), done = mine.filter(f => f.data.status === 'terminee').length, s = m.size || 1; size += s; points += mine.length ? s * done / mine.length : 0;
      return { target: 'missions/' + id, title: m.title, features: `${done}/${mine.length}`, version, ...Object.fromEntries(['startedAt', 'finishedAt', 'targetEnd', 'waiting'].filter(k => m[k]).map(k => [k, m[k]])), ...(m.blocked && { blocked: m.blocked.reason }) };
    });
    const items = work(features);
    return { project: meta.project, progress: size ? Math.round(100 * points / size) + ' %' : '0 %', missions, underWay: items.filter(i => ['prete', 'en_cours', 'a_valider'].includes(i.status)).map(line), blocked: items.filter(i => i.blocked).map(line), lastEvents: events.map(e => e.data), sheet: meta.sheet };
  },
  async read_week(_, db, now) { // the same rules as the page of the week, in site/js/model.js
    const day = n => new Date(now.getTime() + n * 864e5).toISOString().slice(0, 10), today = day(0), to = day(6), from = day(-6);
    const [rows, events] = await Promise.all([db.rows('select=collection,id,data&or=(collection.in.(missions,features),and(collection.eq.registers,id.eq.decisions),and(collection.eq.registers,id.eq.gates),and(collection.eq.meta,id.eq.state))'), db.rows('select=data&collection=eq.history&order=data->>at.desc&limit=200')]);
    const one = (c, id) => rows.find(r => r.collection === c && r.id === id)?.data || {}, items = work(rows.filter(r => r.collection === 'features').sort(byOrder)), open = items.filter(i => i.status !== 'terminee'), dated = [];
    const put = (date, type, target, title) => { if (/^\d{4}-\d\d-\d\d$/.test(date || '') && date <= to) dated.push({ day: date, type, target, title }); };
    for (const i of open) put(i.targetEnd, i.target.includes('/tasks/') ? 'Sous-tâche' : 'Story', i.target, i.title);
    const missions = rows.filter(r => r.collection === 'missions').sort(byOrder), held = missions.filter(m => m.data.blocked && !m.data.finishedAt);
    for (const { id, data: m } of missions) { const mine = items.filter(i => i.mission === id); if (!mine.length || mine.some(i => i.status !== 'terminee')) put(m.targetEnd, 'Epic', 'missions/' + id, m.title); }
    for (const [id, d] of list(one('registers', 'decisions').items)) if (['a_decider', 'non_arbitree', 'a_realiser', 'en_cours'].includes(d.status)) put(d.dueDate, d.decisionRow || !(d.actionRow || d.actionTitle) ? 'Décision' : 'Action', 'registers/decisions/items/' + id, d.actionTitle || d.title);
    for (const [id, g] of list(one('registers', 'gates').items)) for (const date of new Set(list(g.conditions).filter(([, c]) => !['remplie', 'franchie'].includes(c.status)).map(([, c]) => c.targetDate))) put(date, 'Porte', 'registers/gates/items/' + id, `${id} : ${g.title}`);
    for (const m of one('meta', 'state').milestones || []) if (!m.done) put(m.date, 'Objectif', 'meta/state', m.label);
    dated.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    return { from, today, to, events: events.map(e => e.data).filter(e => e.at.slice(0, 10) >= from).reverse(), late: dated.filter(x => x.day < today), due: dated.filter(x => x.day >= today), underWay: open.filter(i => !i.blocked && ['en_cours', 'a_valider'].includes(i.status)).map(line),
      blocked: [...held.map(m => ({ target: 'missions/' + m.id, title: m.data.title, blocked: m.data.blocked.reason })), ...open.filter(i => i.blocked).map(line)] };
  },
  async list_items({ kind, open_only }, db) {
    if (!KINDS.includes(kind)) throw new Refusal('kind must be one of: ' + KINDS.join(', '));
    if (kind === 'history') return (await db.rows('select=data&collection=eq.history&order=data->>at.desc&limit=100')).map(r => r.data);
    let items;
    if (kind === 'missions') items = (await db.rows('select=id,data&collection=eq.missions')).sort(byOrder).map(r => ({ target: 'missions/' + r.id, title: r.data.title, status: r.data.finishedAt ? 'terminee' : r.data.startedAt ? 'en_cours' : 'a_faire', blocked: r.data.blocked, targetEnd: r.data.targetEnd }));
    else if (kind === 'features' || kind === 'tasks') items = work((await db.rows('select=id,data&collection=eq.features')).sort(byOrder)).filter(i => i.target.includes('/tasks/') === (kind === 'tasks'));
    else {
      const id = kind === 'conditions' ? 'gates' : kind, [r] = await db.rows(`select=data&collection=eq.registers&id=eq.${id}`);
      items = list(r?.data.items).flatMap(([k, i]) => kind === 'conditions' ? list(i.conditions).map(([c, v]) => ({ target: `registers/gates/items/${k}/conditions/${c}`, ...v })) : [{ target: `registers/${id}/items/${k}`, ...i }]);
    }
    return items.filter(i => !open_only || !CLOSED.includes(i.status)).map(line);
  },
  async read_items({ targets }, db) {
    if (!Array.isArray(targets) || !targets.length || targets.length > 30) throw new Refusal('targets must be a list of 1 to 30 targets');
    const wanted = targets.map(t => {
      const m = typeof t === 'string' && new RegExp(`^(?:(missions|features)/(${PART})(?:/(tasks)/(${PART}))?|(registers)/(decisions|tests|risks|gates|lots|rules|glossary)/(items)/(${PART})(?:/(conditions)/(${PART}))?|(meta)/(state))$`).exec(t);
      if (!m) throw new Refusal(`unknown target: ${String(t).slice(0, 120)}`); const [collection, id, ...place] = m.slice(1).filter(Boolean); return { target: t, collection, id, place };
    });
    const names = [...new Set(wanted.map(w => `and(collection.eq.${w.collection},id.eq."${w.id}")`))].join(','), rows = await db.rows('select=collection,id,version,data&or=' + encodeURIComponent(`(${names})`));
    return wanted.map(w => { const r = rows.find(x => x.collection === w.collection && x.id === w.id), data = w.place.reduce((o, k) => o && Object.hasOwn(o, k) ? o[k] : undefined, r?.data); return data ? { target: w.target, version: r.version, data } : { target: w.target, missing: true }; });
  },
  async read_days(_, db) {
    const [days, rows] = await Promise.all([db.days(), db.rows('select=id,data&collection=eq.features')]), all = new Map(work(rows).map(i => [i.target, i]));
    return days.map(d => ({ day: d.day, updatedAt: d.updated_at, items: d.items.map(i => ({ ...line({ ...all.get(i.target), target: i.target }), ...(i.note && { note: i.note }) })) }));
  },
  plan_day: ({ day, items }, db) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(Date.parse(day))) throw new Refusal('day must be a day, YYYY-MM-DD');
    return db.call('pilot_day', { day, items: items ?? null }, true);
  },
  try_update: (args, db) => db.call('pilot_write', { operations: args.operations, event: args.event ?? null, dry: true }),
  update_project: (args, db) => db.call('pilot_write', { operations: args.operations, event: args.event ?? null, dry: false }, true),
};

export function handler({ url, key, fetch = globalThis.fetch, log = console.log, now = () => new Date() }) {
  const here = url + '/functions/v1/pilot', metadata = here + '/.well-known/oauth-protected-resource';
  const reply = (status, body, headers = {}) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { ...(body !== undefined && { 'content-type': 'application/json' }), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
  const failure = (status, id, code, message, data) => reply(status, { jsonrpc: '2.0', ...(id !== undefined && { id }), error: { code, message, ...(data && { data }) } });
  const signIn = known => reply(401, { error: known ? 'invalid_token' : 'sign_in_required' }, { 'www-authenticate': `Bearer ${known ? 'error="invalid_token", ' : ''}resource_metadata="${metadata}"` });
  const decode = v => { const m = /^=\?base64\?(.*)\?=$/.exec(v ?? ''); if (!m) return v; try { return new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0))); } catch { return null; } };

  async function answer(request, note) {
    const origin = request.headers.get('origin'), path = new URL(request.url).pathname;
    if (origin !== null && !ORIGINS.includes(origin)) return reply(403, { error: 'origin_not_allowed' });
    if (path.endsWith('/.well-known/oauth-protected-resource')) return request.method === 'GET' ? reply(200, { resource: here, authorization_servers: [url + '/auth/v1'], bearer_methods_supported: ['header'], scopes_supported: ['email'], resource_name: INFO.title }) : reply(405, { error: 'method_not_allowed' }, { allow: 'GET' });
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(request.headers.get('authorization') || '')?.[1];
    if (!token) return signIn(request.headers.has('authorization'));
    if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' }, { allow: 'POST' });
    if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return failure(415, undefined, -32600, 'Content-Type must be application/json');
    const raw = +(request.headers.get('content-length') || 0) > MAX_BODY ? null : await request.text(); let message;
    if (raw === null || raw.length > MAX_BODY) return failure(413, undefined, -32600, 'Request too large');
    try { message = JSON.parse(raw); } catch { return failure(400, undefined, -32700, 'Parse error'); }
    if (message === null || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string' || ('id' in message && !['string', 'number'].includes(typeof message.id))) return failure(400, undefined, -32600, 'Invalid Request');
    const { id, method } = message, params = message.params && typeof message.params === 'object' ? message.params : {}; note.method = method.slice(0, 40);

    // Which way of speaking? A request without a handshake names its version itself; initialize always starts a handshake.
    const named = params._meta?.[META + 'protocolVersion'], header = request.headers.get('mcp-protocol-version'), modern = method !== 'initialize' && (named !== undefined || header === MODERN);
    const asked = modern ? named ?? header : header;
    if (method !== 'initialize' && asked !== null && !VERSIONS.includes(asked)) return failure(400, id, -32022, 'Unsupported protocol version', { supported: VERSIONS, requested: String(asked).slice(0, 40) });
    if (modern && id !== undefined) {
      const same = (name, value) => { const h = decode(request.headers.get(name)); return h === value ? '' : `Header mismatch: ${name}`; };
      const wrong = same('mcp-protocol-version', named) || same('mcp-method', method) || (method === 'tools/call' ? same('mcp-name', params.name) : ''); if (wrong) return failure(400, id, -32020, wrong);
    }

    const db = database({ url, key, fetch }, token);
    try {
      if ((await db.call('pilot_me'))?.pilot !== true) return reply(403, { error: 'not_the_pilot', message: 'This application is not approved, or this account is not the owner. Nothing was read or written.' });
      if (id === undefined) return reply(202); // a notification needs no answer
      const done = (result, more) => reply(200, { jsonrpc: '2.0', id, result: modern ? { resultType: 'complete', ...result, ...more, _meta: { [META + 'serverInfo']: INFO } } : result });
      const cache = { ttlMs: 300_000, cacheScope: 'private' };
      if (method === 'initialize') return done({ protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo: INFO, instructions: INSTRUCTIONS });
      if (method === 'server/discover' && modern) return done({ supportedVersions: VERSIONS, capabilities: { tools: {} }, instructions: INSTRUCTIONS }, cache);
      if (method === 'ping' && !modern) return done({});
      if (method === 'tools/list') return done({ tools: TOOLS }, cache);
      if (method !== 'tools/call') return failure(modern ? 404 : 200, id, -32601, 'Method not found');
      if (!Object.hasOwn(RUN, params.name)) return failure(modern ? 400 : 200, id, -32602, 'Unknown tool');
      note.tool = params.name;
      try { const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {}; return done({ content: [{ type: 'text', text: JSON.stringify(await RUN[params.name](args, db, now())) }], isError: false }); }
      catch (e) { if (!(e instanceof Refusal)) throw e; note.refused = true; return done({ content: [{ type: 'text', text: e.message }], isError: true }); }
    } catch (e) {
      if (e instanceof SignIn) return signIn(true);
      note.error = e.name; return failure(e instanceof Refusal ? 503 : 500, id, -32603, e instanceof Refusal ? e.message : 'Internal error');
    }
  }
  return async request => {
    const from = Date.now(), note = {}, response = await answer(request, note);
    log(JSON.stringify({ status: response.status, ...note, ms: Date.now() - from })); // no token, no address, no content
    return response;
  };
}
