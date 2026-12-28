// The page where the owner lets an application update the project. Supabase sends the owner here with ?authorization_id=...
// The database decides in the end (private.pilots): this page keeps the owner from accepting something by mistake.
(function () {
  'use strict';
  const { url, key, providers } = window.CONFIG, $ = id => document.getElementById(id), HERE = location.origin + location.pathname;
  const HOSTS = ['claude.ai', 'claude.com'], NAMES = { github: 'GitHub', google: 'Google' }; // the only places where an answer may be sent
  const query = new URLSearchParams(location.search), asked = query.get('authorization_id') || '';
  const show = id => { for (const s of document.querySelectorAll('#ask > section')) s.hidden = s.id !== id; };
  const stop = (title, why, other) => { $('title').textContent = title; $('why').textContent = why; $('other').hidden = !other; show('stop'); };
  const failed = () => stop('La demande n’a pas abouti', 'Rien n’a été autorisé. Relancez la connexion depuis l’application, dans un instant.');
  const answer = ({ data, error }) => { if (error) throw error; return data; };
  /** Leaves only for an address of the list, whatever the answer says. */
  const target = address => { try { const u = new URL(address); return u.protocol === 'https:' && HOSTS.includes(u.hostname) ? u : null; } catch (e) { return null; } };
  const leave = address => { const u = target(address); if (u) location.assign(u.href); else failed(); };

  async function start() {
    if (window.top !== window.self) return stop('Page refusée ici', 'Ouvrez cette page dans son propre onglet.'); // no other site may show it in a frame
    if (!url) return stop('Site de démonstration', 'Le projet fictif n’a pas de compte ni de mise à jour.');
    if (!/^[\w-]{10,200}$/.test(asked)) return stop('Aucune demande en cours', 'Cette page s’ouvre depuis l’application qui demande l’accès.');
    const client = window.supabase.createClient(url, key, { auth: { flowType: 'pkce', storageKey: 'mt2-session' } }), oauth = client.auth.oauth, back = HERE + '?authorization_id=' + encodeURIComponent(asked);
    const signIn = () => {
      $('providers').replaceChildren(...providers.map((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mt-button'; if (!i) b.dataset.main = ''; b.textContent = 'Continuer avec ' + NAMES[p];
        b.onclick = async () => { b.disabled = true; try { answer(await client.auth.signInWithOAuth({ provider: p, options: { redirectTo: back } })); } catch (e) { failed(); } }; return b; }));
      show('signin');
    };
    $('other').onclick = async () => { await client.auth.signOut({ scope: 'local' }); signIn(); };
    const { data: { session }, error } = await client.auth.getSession(); if (location.search !== '?authorization_id=' + asked) history.replaceState(null, '', back);
    if (query.has('error')) return stop('Ce compte n’est pas autorisé', 'Seul le propriétaire du projet peut accepter cette demande.', true);
    if (!session) { if (error && error.name === 'AuthRetryableFetchError') throw error; return signIn(); }
    if (!answer(await client.rpc('access_me')).owner) return stop('Réservé au propriétaire', `Vous êtes connecté avec ${session.user.email}. Seul le propriétaire du projet peut accepter cette demande.`, true);
    const demand = await oauth.getAuthorizationDetails(asked);
    if (demand.error) { if (demand.error.status >= 400 && demand.error.status < 500) return stop('Cette demande n’est plus valable', 'Elle a expiré ou a déjà reçu une réponse. Relancez la connexion depuis l’application.'); throw demand.error; }
    const d = demand.data; if (!d.client) return leave(d.redirect_url); // already accepted before, for the same application
    const to = target(d.redirect_uri), reply = async yes => { $('yes').disabled = $('no').disabled = true; try { const r = answer(await oauth[yes ? 'approveAuthorization' : 'denyAuthorization'](asked, { skipBrowserRedirect: true })); if (to) { show('wait'); leave(r.redirect_url); } else stop('Demande refusée', 'Rien n’a été autorisé.'); } catch (e) { failed(); } };
    if (!to) { await reply(false); return stop('Application inconnue', 'La demande a été refusée : sa réponse partirait vers une adresse que le projet ne connaît pas.'); }
    $('name').textContent = d.client.name || 'cette application'; $('email').textContent = session.user.email; $('host').textContent = to.hostname;
    $('yes').onclick = () => reply(true); $('no').onclick = () => reply(false); show('consent');
  }
  const library = document.createElement('script'); library.src = 'vendor/supabase.js'; library.onload = () => start().catch(failed); library.onerror = failed; document.head.append(library);
})();
