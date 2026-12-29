// Mission Tracker, codes: marks the codes and acronyms of a page, and explains the one that the reader points at, touches or reaches by keyboard.
// The words come from the glossary of the project. A link keeps leading where it leads: the explanation only comes beside it.
(function () {
  'use strict';
  const { codes, explain } = window.MODEL, { h, out, status, ic } = window.VIEWS;
  const SKIP = 'button,select,textarea,svg,.sr,.gantt,[data-plain],[data-orig],[data-code]';
  let P = null, card = null, from = null, timer = 0;

  /** Marks every code, and each acronym once: a page of dotted words would be hard to read. */
  function decorate(root, project) {
    P = project; const { find } = codes(P); if (!find) return;
    const seen = new Set([...document.querySelectorAll('#main [data-code]')].map(x => x.dataset.code)), stops = new Set([...document.querySelectorAll('#main .code[role=button]')].map(x => x.dataset.code)), walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
    for (let t = walk.nextNode(); t; t = walk.nextNode()) if (/[A-Z]/.test(t.data) && !t.parentElement.closest(SKIP)) nodes.push(t);
    for (const t of nodes) {
      const parts = [], folded = t.parentElement.closest('details:not([open]) > :not(summary)'); let last = 0; // what is folded does not count as seen
      for (const m of t.data.matchAll(find)) {
        if (seen.has(m[0]) && !/\d/.test(m[0])) continue; if (!folded) seen.add(m[0]);
        const s = document.createElement('span'), a = t.parentElement.closest('a,summary'); s.className = 'code'; s.dataset.code = m[0]; s.textContent = m[0];
        if (a) a.removeAttribute('title'); else if (!stops.has(m[0])) { if (!folded) stops.add(m[0]); s.tabIndex = 0; s.setAttribute('role', 'button'); s.setAttribute('aria-haspopup', 'dialog'); } // one stop per code for the keyboard
        parts.push(t.data.slice(last, m.index), s); last = m.index + m[0].length;
      }
      if (parts.length) t.replaceWith(...parts, t.data.slice(last));
    }
  }

  const short = s => (s.length > 240 ? s.slice(0, 240).replace(/\s+\S*$/, '') + '…' : s);
  const view = x => h`<div class="row"><strong class="big">${x.code}</strong>${x.kind ? h`<span class="mt-tag">${x.kind}</span>` : ''}${x.state ? status(x.state) : ''}<span class="grow"></span><button type="button" class="iconbtn" data-code-close aria-label="Fermer l’explication">${ic('x', 18)}</button></div>
    <dl>${[['Signification', short(x.title)], ['Description', x.text], ['Contexte', x.context]].filter(p => p[1]).map(([k, v]) => h`<dt>${k}</dt><dd>${v}</dd>`)}</dl>
    <div class="row wrap links">${x.href && x.href !== location.hash ? h`<a href="${x.href}">Ouvrir la fiche</a>` : ''}<a href="#codes">Tous les codes</a></div>`;
  function show(el, focus) {
    const x = P && explain(P, el.dataset.code); if (!x) return;
    if (!card) { card = document.createElement('div'); card.id = 'code-card'; card.setAttribute('role', 'dialog'); card.tabIndex = -1; document.body.append(card); }
    clearTimeout(timer); from = el; card.setAttribute('aria-label', 'Explication de ' + x.code); card.innerHTML = out(view(x)); card.hidden = false;
    const r = el.getBoundingClientRect(), w = card.offsetWidth, t = card.offsetHeight, below = r.bottom + 8 + t < innerHeight || r.top < t + 8; // on a phone, the style sheet puts it at the bottom instead
    card.style.left = Math.max(12, Math.min(r.left, document.documentElement.clientWidth - w - 12)) + 'px'; card.style.top = Math.max(8, below ? Math.min(r.bottom + 8, innerHeight - t - 8) : r.top - t - 8) + 'px';
    if (focus) card.focus({ preventScroll: true });
  }
  function hide(back) { clearTimeout(timer); if (!card || card.hidden) return; const inside = card.contains(document.activeElement); card.hidden = true; if (back && inside && from && from.isConnected) from.focus({ preventScroll: true }); from = null; }
  const later = (f, ms) => { clearTimeout(timer); timer = setTimeout(f, ms); }, on = e => e.target instanceof Element && e.target.closest('[data-code]'), inCard = n => n instanceof Node && card && card.contains(n);

  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const el = on(e); if (el) { if (el !== from) later(() => show(el), 250); else clearTimeout(timer); } else if (inCard(e.target)) clearTimeout(timer); });
  document.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && (on(e) || inCard(e.target)) && !inCard(e.relatedTarget) && !(card && card.contains(document.activeElement))) later(hide, 250); });
  document.addEventListener('click', e => {
    if (e.target.closest('[data-code-close]')) { hide(true); return; }
    const el = on(e); if (el && !el.closest('a,summary')) { show(el); return; }
    if (!inCard(e.target) || e.target.closest('a')) hide();
  });
  document.addEventListener('focusin', e => { const a = e.target.closest('a'), el = a && a.querySelector('[data-code]'); if (el && el.textContent === a.textContent && a.matches(':focus-visible')) later(() => show(el), 250); else if (from && !inCard(e.target) && !e.target.contains(from)) hide(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && card && !card.hidden) { e.preventDefault(); hide(true); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.code[role=button]')) { e.preventDefault(); show(e.target, true); }
  });
  addEventListener('scroll', e => { if (card && !card.hidden && !inCard(e.target) && getComputedStyle(card).bottom !== '0px') hide(); }, { capture: true, passive: true });
  window.CODES = { decorate, hide };
})();
