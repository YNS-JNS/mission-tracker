// The welcome message and the invitation, in HTML and in plain text, made from the same content. Mail programs ignore most of CSS: tables and inline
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

const F = "font-family:'Hanken Grotesk','Segoe UI',Helvetica,Arial,sans-serif;", P = `margin:0;${F}font-size:16px;line-height:25px;color:#1d1e21`, MUTED = `margin:0;${F}font-size:14px;line-height:21px;color:#5b5e65`;
const row = (inside, top = 24) => `<tr><td style="padding:${top}px 32px 0">${inside}</td></tr>`, h2 = s => `<h2 style="margin:0;${F}font-size:18px;line-height:26px;font-weight:600;color:#1d1e21">${esc(s)}</h2>`;
const table = rows => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>`;
const button = (to, words) => row(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#1d1e21" style="border-radius:7px"><a href="${esc(to)}" style="display:inline-block;padding:13px 22px;${F}font-size:16px;line-height:22px;font-weight:600;color:#ffffff;text-decoration:none">${esc(words)}</a></td></tr></table>`);
const steps = list => row(table(list.map(([t, s], i) => `<tr><td width="34" valign="top" style="padding:12px 0 0;${F}font-size:18px;line-height:25px;font-weight:600;color:#5b5e65">${i + 1}</td><td style="padding:12px 0 0"><p style="${P};font-weight:600">${esc(t)}</p><p style="${MUTED}">${esc(s)}</p></td></tr>`).join('')), 0);
const numbered = list => list.map(([t, s], i) => `${i + 1}. ${t}. ${s}`).join('\n');
const page = ({ subject, preview, title, body, why }) => `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f7f7f8">
<div style="display:none;max-height:0;overflow:hidden">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f7f7f8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:600px;border:1px solid #d0d2d8;border-radius:10px">
${row(`<p style="${MUTED};font-weight:600;color:#1d1e21">Mission Tracker</p>`, 28)}
${row(`<h1 style="margin:0;${F}font-size:26px;line-height:34px;font-weight:600;color:#1d1e21">${esc(title)}</h1>`, 16)}
${body.join('\n')}
<tr><td style="padding:24px 32px 28px"><p style="${MUTED};font-size:13px;line-height:19px;border-top:1px solid #d0d2d8;padding-top:16px">${esc(why)}</p></td></tr>
</table></td></tr></table></body></html>`;

export function message({ site, sample = false }) {
  const subject = (sample ? 'Essai : ' : '') + TITLE, link = p => site + '#' + p;
  const text = [TITLE, INTRO, `Ouvrir Mission Tracker : ${site}`, SAFE, 'POUR COMMENCER', numbered(STEPS), 'LES AUTRES PAGES', PAGES.map(([t, p, s]) => `- ${t} : ${s}\n  ${link(p)}`).join('\n'),
    'LES MOTS UTILISÉS', WORDS.map(([t, s]) => `- ${t} : ${s}`).join('\n'), BACK, WHY].join('\n\n') + '\n';
  const html = page({ subject, preview: 'Votre accès est ouvert. Trois étapes suffisent pour commencer.', title: TITLE, why: WHY, body: [
    row(`<p style="${P}">${esc(INTRO)}</p>`, 12), button(site, 'Ouvrir Mission Tracker'), row(`<p style="${MUTED}">${esc(SAFE)}</p>`, 16),
    row(h2('Pour commencer'), 32), steps(STEPS), row(h2('Les autres pages'), 32),
    row(table(PAGES.map(([t, p, s]) => `<tr><td style="padding:10px 0;border-bottom:1px solid #ecedf0"><p style="${P}"><a href="${esc(link(p))}" style="color:#1d1e21;font-weight:600">${esc(t)}</a></p><p style="${MUTED}">${esc(s.charAt(0).toUpperCase() + s.slice(1))}</p></td></tr>`).join('')), 4),
    row(h2('Les mots utilisés'), 32), row(WORDS.map(([t, s]) => `<p style="${P};padding-top:8px"><strong>${esc(t)}</strong> : ${esc(s)}</p>`).join(''), 0), row(`<p style="${P}">${esc(BACK)}</p>`, 28),
  ] });
  return { subject, text, html };
}

/** The invitation, sent when the owner adds an address. `host` is the name Google shows during the sign-in. */
export function invitation({ site, to, host }) {
  const subject = 'Votre invitation à Mission Tracker', title = 'Votre accès au projet est prêt';
  const intro = 'Le propriétaire du projet vous donne accès à Mission Tracker, le site où l’équipe suit l’avancement : ce qui est fait, ce qui est en cours et ce qui vient ensuite.';
  const only = 'L’accès est ouvert seulement pour cette adresse :', list = [
    ['Ouvrez le site', 'Utilisez le bouton ci-dessus, sur un ordinateur ou un téléphone. Il n’y a rien à installer.'],
    ['Choisissez Google ou GitHub', 'Prenez celui où vous avez un compte avec l’adresse ci-dessus. Mission Tracker ne vous demande aucun mot de passe.'],
    ['Acceptez la connexion', `Google affiche « ${host} » : c’est le service de connexion du site, vous pouvez continuer.`],
  ];
  const help = [['« Votre adresse n’est pas autorisée »', 'Vous êtes connecté avec un autre compte. Changez de compte et prenez l’adresse ci-dessus.'], ['Vous n’avez ni compte Google ni compte GitHub avec cette adresse', 'Donnez une autre adresse au propriétaire du projet : il l’ajoutera à la place de celle-ci.']];
  const after = 'Vous pourrez tout consulter, sans risque de modifier quoi que ce soit. Un second e-mail, avec un petit guide, arrive après votre première connexion.';
  const why = 'Vous recevez ce message parce que le propriétaire du projet a ajouté votre adresse. Si vous n’attendiez pas cette invitation, ignorez-la : aucun compte n’a été créé.';
  const text = [title, intro, `Ouvrir Mission Tracker : ${site}`, `${only} ${to}`, 'COMMENT ACCÉDER AU SITE', numbered(list).replace('le bouton ci-dessus', 'le lien ci-dessus'), 'EN CAS DE PROBLÈME', help.map(([t, s]) => `- ${t} : ${s}`).join('\n'), after, why].join('\n\n') + '\n';
  const html = page({ subject, preview: 'Trois étapes suffisent pour vous connecter.', title, why, body: [
    row(`<p style="${P}">${esc(intro)}</p>`, 12), button(site, 'Ouvrir Mission Tracker'), row(`<p style="${MUTED}">${esc(only)}</p><p style="${P};font-weight:600;word-break:break-all">${esc(to)}</p>`, 20),
    row(h2('Comment accéder au site'), 32), steps(list), row(h2('En cas de problème'), 32), row(help.map(([t, s]) => `<p style="${P};font-weight:600;padding-top:8px">${esc(t)}</p><p style="${MUTED}">${esc(s)}</p>`).join(''), 0), row(`<p style="${P}">${esc(after)}</p>`, 28),
  ] });
  return { subject, text, html };
}
