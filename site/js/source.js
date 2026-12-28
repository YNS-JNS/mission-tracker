// Mission Tracker, data source. The rest of the app only knows this interface:
//   SOURCE.subscribe(onData, onError) -> stop()   onData receives { missions, features, history, registers, meta }, again after each change
//   SOURCE.original(name) -> Promise              one archived sheet, read only when someone opens an original row
// onError receives { code: 'signin' } when the visitor must sign in, anything else for a failure.
// Today it serves the fictive sample project. The online database replaces this file only.
(function () {
  'use strict';
  const BASE = '2026-01-15', DAY = 864e5;
  let sample = null;
  /** The sample is written around BASE. Every date moves with today, so the example never looks abandoned. */
  function shift(text, today) {
    const days = Math.round((Date.UTC(...today) - Date.parse(BASE)) / DAY);
    return text.replace(/\b\d{4}-\d\d-\d\d(?=[T"])/g, d => new Date(Date.parse(d) + days * DAY).toISOString().slice(0, 10));
  }
  const load = () => sample = sample || fetch('demo/project.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(t => { const n = new Date(); return JSON.parse(shift(t, [n.getFullYear(), n.getMonth(), n.getDate()])); })
    .catch(e => { sample = null; throw e; });
  window.SOURCE = {
    subscribe(onData, onError) { let on = true; load().then(d => on && onData(d), e => on && onError(e)); return () => { on = false; }; },
    original: name => load().then(d => { if (!d.originals[name]) throw new Error('unknown sheet'); return d.originals[name]; }),
  };
})();
