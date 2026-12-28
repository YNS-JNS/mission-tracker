// Mission Tracker, exports: CSV and PDF files built in the browser from the project on screen.
(function () {
  'use strict';
  const V = window.VIEWS, { STATUS, KINDS, PRIORITY, isoDay, toDate } = window.MODEL;
  const st = k => (STATUS[k] || [k || ''])[0], day = s => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');
  /** Semicolons and a BOM for French spreadsheets. A cell that a spreadsheet would run as a formula gets a leading apostrophe. */
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+@\t\r]/.test(s) || /^-[^\s\d]/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = rows => '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
  const proofs = it => (it.proofs || []).map(p => (p.type === 'pr' ? `PR ${p.ref}` : p.type === 'commit' ? p.ref.slice(0, 7) : p.ref)).join(', ');
  const CSV = {
    features(P, S) {
      const one = (f, t) => { const x = t || f; return [f.missionRef.order, f.missionRef.title, f.title, t ? t.title : '', x.sourceId || '', st(x.state), x.isBlocked ? x.blocked.reason : '', PRIORITY[x.priority] || '', x.lot || '', day(x.startedAt), day(x.finishedAt), day(x.targetStart), day(x.targetEnd), x.acceptance || '', x.testsText || '', proofs(x), x.notes || '']; };
      const tab = S.featView === 'kanban' ? () => true : V.FTABS.find(t => t[0] === S.featTab)[2];
      return ['fonctionnalites', [['Mission', 'Titre de la mission', 'Fonctionnalité', 'Tâche', 'ID', 'Statut', 'Bloqué par', 'Priorité', 'Lot', 'Commencée', 'Terminée', 'Prévue du', 'Prévue au', 'Critère d’acceptation', 'Tests', 'Preuves', 'Notes'], ...V.filtered(P, S).filter(tab).flatMap(f => [one(f), ...f.tasks.map(t => one(f, t))])]];
    },
    history(P, S) { const t = V.HT.find(x => x[0] === S.histTab)[2]; return ['historique', [['Date', 'Heure', 'Type', 'Événement', 'Mission', 'Fonctionnalité'], ...P.history.filter(x => t(x) && V.inPeriod(x, P, S.histPeriod)).map(x => [day(isoDay(toDate(x.at))), new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(toDate(x.at)), KINDS[x.kind] || '', x.text, P.index[x.mission] ? P.index[x.mission].item.order : '', P.index[x.item] ? P.index[x.item].title : ''])]]; },
    decisions(P, S) { const t = V.DT.find(x => x[0] === S.decTab)[2]; return ['decisions-et-actions', [['ID', 'Décision', 'Action', 'Description', 'Responsable', 'Échéance', 'Statut', 'Décidée le', 'Portes', 'Lots', 'Débloque', 'Commentaires', 'Suivi'], ...P.decisions.filter(d => t(d) && V.within(P, S, 'decisions')(d)).map(d => [d.id, d.isDecision ? d.title : '', d.actionTitle || '', d.actionDescription || '', d.ownerRole || '', day(d.dueDate) || d.dueText || '', st(d.status), day(d.decidedAt), (d.gateIds || []).join(', '), d.lots || '', d.unlocks || '', d.notes || '', d.actionNotes || ''])]]; },
    lots(P) { return ['lots', [['Lot', 'Intitulé', 'Éléments', 'Terminés', 'En cours', 'Bloqués', 'Avancement (%)', 'Prévu du', 'Prévu au', 'Période'], ...P.lots.map(l => [l.id, l.title, l.total, l.done, l.doing, l.blocked, Math.round(l.share * 100), day(l.plannedStart), day(l.plannedEnd), l.plannedText || ''])]]; },
    gates(P) { return ['portes', [['Porte', 'Titre', 'Condition', 'Responsable', 'Statut', 'Preuve attendue', 'Date cible', 'Date réelle', 'Commentaires'], ...P.gates.flatMap(g => g.conditions.map(c => [g.id, g.title, c.title, c.ownerRole || '', st(c.status), c.expectedProof || '', day(c.targetDate), day(c.actualDate), c.notes || '']))]]; },
    tests(P, S) { const t = V.TT.find(x => x[0] === S.testTab)[2]; return ['tests', [['ID', 'Nom', 'Niveau', 'Critère', 'Lot', 'Statut', 'Écrit le', 'Exécuté le', 'Résultat', 'Preuve', 'Commentaires'], ...P.tests.filter(x => t(x) && V.within(P, S, 'tests')(x)).map(x => [x.id, x.title, x.level || '', x.criteria || '', x.lots || '', st(x.status), day(x.implementedAt), day(x.executedAt), x.result || '', x.proof || '', x.notes || ''])]]; },
    risks(P, S) { return ['risques', [['ID', 'Risque', 'Probabilité', 'Impact', 'Niveau', 'Mesure prévue', 'Responsable', 'Statut', 'Commentaires'], ...P.risks.filter(r => (!S.riskCell || `${r.probability}-${r.impact}` === S.riskCell) && V.within(P, S, 'risques')(r)).map(r => [r.id, r.title, r.probability, r.impact, r.level, r.mitigation || '', r.ownerRole || '', st(r.status), r.notes || ''])]]; },
  };

  function roadmapBlocks(P) {
    const plain = x => V.out(x).replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    return [['t', 'Roadmap'], ['s', `Projet ${P.meta.project || ''}, au ${V.long(P.today)}. Avancement : ${P.percent} %.`], ['line'], ...P.missions.flatMap(m => [['h', `${m.order}. ${m.title}`], ['p', `${st(m.state)}, ${m.doneCount} sur ${m.total}, ${plain(V.missionDate(m)).replace(/^[ÀA]/, c => c.toLowerCase()).replace(/\.$/, '')}.${m.waiting && !m.done ? ` ${m.waiting}.` : ''}`], ...m.features.map(f => ['li', `${f.title} : ${st(f.state).toLowerCase()}${f.done && f.finishedAt ? `, ${V.short(f.finishedAt)}` : ''}`])])];
  }
  const text = (P, B) => B.map(([t, s]) => t === 'line' ? '' : t === 'li' ? '- ' + s : t === 'h' ? '\n' + s : s).filter((x, i, a) => x || a[i - 1]).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

  let lib; // the PDF library is loaded only when a PDF is asked for
  const loadPdf = () => lib = lib || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = () => ok(window.jspdf.jsPDF); s.onerror = () => { lib = null; no(new Error('pdf')); }; document.head.append(s); });
  function pdf(J, P, B) {
    const d = new J({ unit: 'mm', format: 'a4' }), L = 20, W = 170; let y = 24;
    // the standard PDF fonts only hold Latin-1 characters
    const cl = s => s.replace(/[\u202f\u00a0]/g, ' ').replace(/[’‘]/g, "'").replace(/…/g, '...').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/→/g, 'vers').replace(/≤/g, 'au plus').replace(/≥/g, 'au moins').replace(/[–—]/g, '-').replace(/[^\u0000-\u00ff]/g, '');
    const room = mm => { if (y + mm > 280) { d.addPage(); y = 24; } };
    const put = (s, size, bold, color, x, lh, gap) => { d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(...color); for (const l of d.splitTextToSize(cl(s), W - (x - L))) { room(lh); d.text(l, x, y); y += lh; } y += gap; };
    for (const [t, s] of B) {
      if (t === 't') put(s, 20, true, [29, 30, 33], L, 9, 0);
      else if (t === 's') put(s, 11, false, [91, 94, 101], L, 6, 3);
      else if (t === 'h') { y += 3; room(18); put(s, 13, true, [29, 30, 33], L, 6.5, .5); }
      else if (t === 'li') { room(5.4); d.setFillColor(91, 94, 101); d.circle(L + 1.5, y - 1.2, .6, 'F'); put(s, 10.5, false, [50, 52, 58], L + 5, 5.2, 1); }
      else if (t === 'line') { // the mission line, weighted like on screen
        let x = L; const gap = .8, u = (W - gap * (P.missions.length - 1)) / P.size;
        for (const m of P.missions) { const w = u * m.size; d.setFillColor(236, 237, 240); d.setDrawColor(208, 210, 216); d.roundedRect(x, y - 2, w, 5, .8, .8, 'FD'); if (m === P.current && !m.done) d.setFillColor(32, 97, 171); else d.setFillColor(63, 143, 106); if (m === P.current || m.share > 0) d.roundedRect(x, y - 2, m === P.current ? w : Math.max(1.6, w * m.share), 5, .8, .8, 'F'); if (m.isBlocked) { d.setDrawColor(181, 53, 41); d.roundedRect(x, y - 2, w, 5, .8, .8, 'S'); } d.setFont('helvetica', m === P.current ? 'bold' : 'normal'); d.setFontSize(8); d.setTextColor(91, 94, 101); d.text(String(m.order), x + w / 2, y + 7, { align: 'center' }); x += w + gap; }
        y += 15;
      } else put(s, 10.5, false, [50, 52, 58], L, 5.2, 1.2);
    }
    const n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i); d.setFont('helvetica', 'normal'); d.setFontSize(9); d.setTextColor(91, 94, 101); d.text('Mission Tracker', L, 288); d.text(`${i} / ${n}`, L + W, 288, { align: 'right' }); }
    return d.output('blob');
  }
  const EXPORTS = { csv: (k, P, S) => { const [name, rows] = CSV[k](P, S); return { filename: `mission-tracker-${name}-${P.today}.csv`, data: new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }), rows }; }, pdf: async (k, P, S) => { const J = await loadPdf(), B = k === 'roadmap' ? roadmapBlocks(P) : V.report(P, S.report); return { filename: `mission-tracker-${k === 'roadmap' ? 'roadmap' : 'compte-rendu'}-${P.today}.pdf`, data: pdf(J, P, B) }; }, text, loadPdf };
  window.EXPORTS = EXPORTS;
})();
