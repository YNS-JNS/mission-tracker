// The welcome message, in HTML and in plain text, made from the same content. Mail programs ignore most of CSS: tables and inline
// styles only, no picture, no font to load, nothing that follows the reader.
const STEPS = [
  ['Ouvrez le tableau de bord', 'L’avancement du projet, le travail en cours et les points bloqués tiennent sur une page.'],
  ['Regardez « Cette semaine »', 'Ce qui vient d’être fait, ce qui arrive et ce qui est en retard.'],
  ['Ouvrez une carte', 'Chaque élément montre son statut, ses dates, ses commentaires et son historique.'],
];
const PAGES = [
  ['Roadmap', 'roadmap', 'les grandes étapes, dans l’ordre'], ['Chronologie', 'gantt', 'les mêmes étapes, placées sur un calendrier'],
  ['Backlog', 'fonctionnalites', 'tout le travail, avec des filtres'], ['Décisions et actions', 'decisions', 'ce qui est décidé et ce qui attend une réponse'],
  ['Codes et acronymes', 'codes', 'ce que veulent dire les codes et les abréviations du projet'],
  ['Rapports', 'comptes-rendus', 'un résumé à lire, à copier ou à enregistrer en PDF'],
];
const WORDS = [
  ['Epic', 'une grande étape du projet'], ['Story', 'une fonctionnalité de cette étape'], ['Sous-tâche', 'un travail précis dans une Story'],
  ['Porte', 'des conditions à remplir avant une étape sensible'],
];
const TITLE = 'Bienvenue dans Mission Tracker', INTRO = 'Votre accès est ouvert. Mission Tracker réunit tout le suivi du projet au même endroit : ce qui est fait, ce qui est en cours et ce qui vient ensuite.';
const SAFE = 'Vous êtes en consultation : vous pouvez tout parcourir, sans risque de modifier quoi que ce soit.';
const BACK = 'Pour revenir, utilisez le même compte Google ou GitHub. Une nouvelle connexion est demandée tous les 30 jours.';
const WHY = 'Vous recevez ce message une seule fois, parce que le propriétaire du projet a autorisé votre adresse et que vous venez de vous connecter.';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function message({ site, sample = false }) {
  const subject = (sample ? 'Essai : ' : '') + TITLE, link = p => site + '#' + p;
  const text = [TITLE, INTRO, `Ouvrir Mission Tracker : ${site}`, SAFE, 'POUR COMMENCER', STEPS.map(([t, s], i) => `${i + 1}. ${t}. ${s}`).join('\n'), 'LES AUTRES PAGES', PAGES.map(([t, p, s]) => `- ${t} : ${s}\n  ${link(p)}`).join('\n'),
    'LES MOTS UTILISÉS', WORDS.map(([t, s]) => `- ${t} : ${s}`).join('\n'), BACK, WHY].join('\n\n') + '\n';
  const F = "font-family:'Hanken Grotesk','Segoe UI',Helvetica,Arial,sans-serif;", P = `margin:0;${F}font-size:16px;line-height:25px;color:#1d1e21`, MUTED = `margin:0;${F}font-size:14px;line-height:21px;color:#5b5e65`;
  const row = (inside, top = 24) => `<tr><td style="padding:${top}px 32px 0">${inside}</td></tr>`, h2 = s => `<h2 style="margin:0;${F}font-size:18px;line-height:26px;font-weight:600;color:#1d1e21">${esc(s)}</h2>`;
  const table = rows => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`;
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f7f7f8">
<div style="display:none;max-height:0;overflow:hidden">Votre accès est ouvert. Trois étapes suffisent pour commencer.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f7f7f8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;border:1px solid #d0d2d8;border-radius:10px">
${row(`<p style="${MUTED};font-weight:600;color:#1d1e21">Mission Tracker</p>`, 28)}
${row(`<h1 style="margin:0;${F}font-size:26px;line-height:34px;font-weight:600;color:#1d1e21">${esc(TITLE)}</h1>`, 16)}
${row(`<p style="${P}">${esc(INTRO)}</p>`, 12)}
${row(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#1d1e21" style="border-radius:7px"><a href="${esc(site)}" style="display:inline-block;padding:13px 22px;${F}font-size:16px;line-height:22px;font-weight:600;color:#ffffff;text-decoration:none">Ouvrir Mission Tracker</a></td></tr></table>`)}
${row(`<p style="${MUTED}">${esc(SAFE)}</p>`, 16)}
${row(h2('Pour commencer'), 32)}
${row(table(STEPS.map(([t, s], i) => `<tr><td width="34" valign="top" style="padding:12px 0 0;${F}font-size:18px;line-height:25px;font-weight:600;color:#5b5e65">${i + 1}</td><td style="padding:12px 0 0"><p style="${P};font-weight:600">${esc(t)}</p><p style="${MUTED}">${esc(s)}</p></td></tr>`).join('')), 0)}
${row(h2('Les autres pages'), 32)}
${row(table(PAGES.map(([t, p, s]) => `<tr><td style="padding:10px 0;border-bottom:1px solid #ecedf0"><p style="${P}"><a href="${esc(link(p))}" style="color:#1d1e21;font-weight:600">${esc(t)}</a></p><p style="${MUTED}">${esc(s.charAt(0).toUpperCase() + s.slice(1))}</p></td></tr>`).join('')), 4)}
${row(h2('Les mots utilisés'), 32)}
${row(WORDS.map(([t, s]) => `<p style="${P};padding-top:8px"><strong>${esc(t)}</strong> : ${esc(s)}</p>`).join(''), 0)}
${row(`<p style="${P}">${esc(BACK)}</p>`, 28)}
<tr><td style="padding:24px 32px 28px"><p style="${MUTED};font-size:13px;line-height:19px;border-top:1px solid #d0d2d8;padding-top:16px">${esc(WHY)}</p></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
