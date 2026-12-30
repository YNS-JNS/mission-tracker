// Mission Tracker, data source. The rest of the app only knows this interface:
//   SOURCE.subscribe(onData, onError) -> stop()   onData receives { missions, features, history, registers, meta }, again after each change, and days for the owner
//   SOURCE.original(name) -> Promise              one archived sheet, read only when someone opens an original row
//   SOURCE.changes(target) -> Promise             { changes, more }, what changed on one item, read only when someone asks for it
//   SOURCE.account                                null, or { email, owner } once someone authorised is signed in
//   SOURCE.providers, signIn(provider), signOut() sign-in choices, empty with the sample
//   SOURCE.welcomeSample() -> Promise             sends the welcome message to the owner, to see it
//   SOURCE.access.list() / add(email) / remove(email) / invite(email)   the access list and its invitation message, answered by the database to the owner only
// onError receives { code: 'signin', expired } when the visitor must sign in, { code: 'denied', email } when their address is not
// authorised, anything else for a failure. Without an address in config.js, the fictive sample is served.
(function () {
  'use strict';
  const { url, key, providers } = window.CONFIG;
  window.SOURCE = url ? online() : sampleProject();

  function sampleProject() {
    const BASE = '2026-01-15', DAY = 864e5; let sample = null;
    /** The sample is written around BASE. Every date moves with today, so the example never looks abandoned. */
    const shift = (text, today) => { const days = Math.round((Date.UTC(...today) - Date.parse(BASE)) / DAY); return text.replace(/\b\d{4}-\d\d-\d\d(?=[T"])/g, d => new Date(Date.parse(d) + days * DAY).toISOString().slice(0, 10)); };
    const load = () => sample = sample || fetch('demo/project.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => { const n = new Date(); return JSON.parse(shift(t, [n.getFullYear(), n.getMonth(), n.getDate()])); })
      .catch(e => { sample = null; throw e; });
    return {
      account: null, providers: [],
      subscribe(onData, onError) { let on = true; load().then(d => on && onData(d), e => on && onError(e)); return () => { on = false; }; },
      original: name => load().then(d => { if (!d.originals[name]) throw new Error('unknown sheet'); return d.originals[name]; }),
      changes: target => load().then(d => ({ changes: (d.changes || {})[target] || [], more: false })),
    };
  }

  function online() {
    const PAGE = 1000, AGAIN = 5 * 60e3, RETURN = 'mt2-return', HERE = location.origin + location.pathname;
    let client = null, failed = '', welcomed = false;
    // Back from GitHub or Google: the address holds a one-time code, or the reason of a refusal.
    const back = new URLSearchParams(location.search);
    if (back.has('error')) { failed = /not authorised|signups? not allowed/i.test(back.get('error_description') || '') ? 'denied' : 'failed'; history.replaceState(null, '', HERE); }
    const ready = () => client = client || new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'vendor/supabase.js'; s.onerror = () => { client = null; no(new Error('library')); };
      s.onload = () => ok(window.supabase.createClient(url, key, { auth: { flowType: 'pkce', storageKey: 'mt2-session' } })); document.head.append(s);
    }).then(async c => {
      await c.auth.getSession(); // exchanges the one-time code when there is one
      if (back.has('code')) { let hash = ''; try { hash = sessionStorage.getItem(RETURN) || ''; sessionStorage.removeItem(RETURN); } catch (e) { /* private browsing */ } if (location.search) history.replaceState(null, '', HERE); if (/^#[\w.-]+$/.test(hash)) location.hash = hash; }
      return c;
    });
    const answer = ({ data, error }) => { if (error) throw error; return data; };
    const welcome = async (c, body) => { const { data, error } = await c.functions.invoke('welcome', { method: 'POST', body }); if (error) throw Object.assign(error, { reason: (await error.context?.json?.().catch(() => null))?.error }); return data; }; // the database decides if one is due, and to whom
    const api = {
      account: null, providers,
      subscribe(onData, onError) {
        let on = true, c = null, channel = null, wait = 0, running = false, again = false;
        const load = async () => {
          if (!on) return; if (running) { again = true; return; } running = true;
          try {
            c = c || await ready();
            const { data: { session }, error } = await c.auth.getSession(); if (!session && error && error.name === 'AuthRetryableFetchError') throw error; // no network is not a sign-out
            if (!session) { api.account = null; const code = failed; failed = ''; if (on) onError(code === 'denied' ? { code } : { code: 'signin', failed: !!code }); return; }
            const me = answer(await c.rpc('access_me')); // asked each time: a removed access must stop here too
            if (me.expired) { api.account = null; await c.auth.signOut({ scope: 'local' }); if (on) onError({ code: 'signin', expired: true }); return; }
            if (!me.allowed) { api.account = null; if (on) onError({ code: 'denied', email: session.user.email }); return; }
            api.account = { email: session.user.email, owner: me.owner };
            const project = { missions: {}, features: {}, history: {}, registers: {}, meta: {} };
            for (let from = 0, rows; ; from += PAGE) {
              rows = answer(await c.from('documents').select('collection,id,data').neq('collection', 'originals').order('collection').order('id').range(from, from + PAGE - 1));
              for (const r of rows) if (r.collection === 'meta') { if (r.id === 'state') project.meta = r.data; } else project[r.collection][r.id] = r.data;
              if (rows.length < PAGE) break;
            }
            if (me.owner) project.days = await c.from('days').select('day,items,updated_at').order('day', { ascending: false }).limit(8).then(r => (r.error ? null : r.data), () => null); // the owner's private list; the project shows even without it
            if (on) onData(project);
            if (me.welcome && !welcomed) { welcomed = true; welcome(c).catch(() => {}); } // never in the way of the page; the owner sees a failure in the access list
            if (on && !channel) { const on_ = (ch, table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, soon); channel = on_(c.channel('project'), 'documents'); if (me.owner) on_(channel, 'days'); channel.subscribe(); }
          } catch (e) { if (on) onError(e); } finally { running = false; if (again) { again = false; soon(); } }
        };
        const soon = () => { clearTimeout(wait); wait = setTimeout(load, 400); }; // several changes often land together
        const seen = () => { if (!document.hidden) soon(); };
        const every = setInterval(() => { if (!document.hidden) load(); }, AGAIN);
        document.addEventListener('visibilitychange', seen); addEventListener('online', seen); load();
        return () => { on = false; clearTimeout(wait); clearInterval(every); document.removeEventListener('visibilitychange', seen); removeEventListener('online', seen); if (channel) c.removeChannel(channel); };
      },
      original: async name => { const r = answer(await (await ready()).from('documents').select('data').eq('collection', 'originals').eq('id', name).maybeSingle()); if (!r) throw new Error('unknown sheet'); return r.data; },
      changes: async target => answer(await (await ready()).rpc('item_changes', { target })),
      async signIn(provider) {
        try { sessionStorage.setItem(RETURN, location.hash); } catch (e) { /* private browsing: back to the first page */ }
        answer(await (await ready()).auth.signInWithOAuth({ provider, options: { redirectTo: HERE, queryParams: provider === 'google' ? { prompt: 'select_account' } : {} } }));
      },
      async signOut() { api.account = null; await (await ready()).auth.signOut({ scope: 'local' }); },
      welcomeSample: async () => welcome(await ready()),
      access: {
        list: async () => answer(await (await ready()).rpc('access_list')),
        add: async address => answer(await (await ready()).rpc('access_add', { address })),
        remove: async address => answer(await (await ready()).rpc('access_remove', { address })),
        invite: async address => welcome(await ready(), { invite: address }),
      },
    };
    return api;
  }
})();
