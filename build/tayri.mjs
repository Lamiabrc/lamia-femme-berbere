// Le cadre partagé de TAYRI. Les URL et les fonctions métier restent celles de la Maison.
import { compteUniqueHtml, tarifsParcoursHtml } from '../content/parcours.mjs';
import { tayriCommunaute } from '../content/pages.mjs';
import { LIVE_REPERE } from '../content/chaines-lamia.mjs';
import { liensChainesLamia } from './chaines-lamia.mjs';
export const NAVIGATION_TAYRI = [
  { id: 'accueil', href: '/', label: 'Accueil', icon: 'house' },
  { id: 'rencontres', href: '/rencontres/', label: 'Rencontres', icon: 'profils' },
  { id: 'annonces', href: '/rencontres/#profils-anonymes', label: 'Annonces anonymes', icon: 'lettre' },
  { id: 'messages', href: '/mon-espace/#discussion', label: 'Messages', icon: 'message-circle' },
  { id: 'agence', href: '/agence-matrimoniale/', label: 'Agence matrimoniale', icon: 'handshake' },
  { id: 'couple', href: '/espace-couple/', label: 'Notre couple', icon: 'heart' },
  { id: 'boutique', href: '/boutique/', label: 'Boutique', icon: 'gem' },
  { id: 'compte', href: '/mon-espace/', label: 'Mon espace', icon: 'compte' },
];

export function rubriqueTayri(path) {
  const p = String(path || '/').replace(/^\/(en|ar|kab)(?=\/)/, '') || '/';
  if (p === '/') return 'accueil';
  if (/^\/(notre-couple|espace-couple)(\/|$)/.test(p)) return 'couple';
  if (/^\/(agence-matrimoniale|dossier-diaspora)(\/|$)/.test(p)) return 'agence';
  if (/^\/(boutique|ecrin|bibliotheque|grenier|produit|werdi-ouvre-les-yeux)(\/|$)/.test(p)) return 'boutique';
  if (/^\/(rencontres|speed-dating|salon|abonnement)(\/|$)/.test(p)) return 'rencontres';
  return /^\/mon-espace(\/|$)/.test(p) ? 'compte' : null;
}

// L'univers dépend de l'adresse, pas de la pièce historique réutilisée par certains outils.
export function universTayri(path, room) {
  const p = String(path || '/').replace(/^\/(en|ar|kab)(?=\/)/, '') || '/';
  if (p === '/') return 'accueil';
  if (/^\/(notre-couple|espace-couple)(\/|$)/.test(p)) return 'couple';
  if (/^\/speed-dating(\/|$)/.test(p)) return 'boudoir';
  if (/^\/confidences(?:\/|$)/.test(p)) return 'confidences';
  if (/^\/mon-espace(?:\/|$)/.test(p)) return 'compte';
  if (/^\/(bibliotheque|werdi-ouvre-les-yeux)(\/|$)/.test(p)) return 'bibliotheque';
  if (/^\/(ecrin|galerie)(\/|$)/.test(p)) return 'ecrin';
  if (/^\/grenier(\/|$)/.test(p)) return 'grenier';
  if (/^\/(agence-matrimoniale|dossier-diaspora)(\/|$)/.test(p)) return 'agence';
  if (/^\/produit(\/|$)/.test(p)) return ({ bibliotheque: 'bibliotheque', ecrin: 'ecrin', grenier: 'grenier' })[room?.slug] || 'boutique';
  if (/^\/boutique(\/|$)/.test(p)) return 'boutique';
  if (/^\/(rencontres|abonnement|salon)(\/|$)/.test(p)) return 'rencontres';
  return 'maison';
}

export function entreeTayri(path, room) {
  const univers = universTayri(path, room);
  if (univers === 'accueil') return '';
  const p = String(path).replace(/^\/(en|ar|kab)(?=\/)/, '') || '/';
  // Découvrir a déjà ses onglets (Découvrir, Mes matchs, Discussions, Lives, Mon profil) et la barre du bas :
  // la ligne « Les Rencontres · Découvrir les profils · … » en faisait un troisième menu (Lamia, 2 déc. 2026).
  if (/^\/rencontres\/swipe\/?$/.test(p)) return '';
  const labels = { agence: 'L’agence matrimoniale', couple: 'Notre couple', boudoir: 'Le Boudoir des Rencontres', confidences: 'Les Confidences avec Lamia', compte: 'Mon espace', bibliotheque: 'La Bibliothèque de Yemma', ecrin: 'L’Écrin', grenier: 'Le Grenier', boutique: 'La boutique de Lamia', rencontres: 'Les Rencontres', maison: 'La Maison' };
  const boutique = ['boutique', 'bibliotheque', 'ecrin', 'grenier'].includes(univers);
  const liens = boutique ? [['/boutique/', 'Toute la boutique'], ['/ecrin/', 'L’Écrin'], ['/bibliotheque/', 'La Bibliothèque'], ['/grenier/', 'Le Grenier']]
    : ['rencontres', 'boudoir'].includes(univers) ? [['/rencontres/', 'Les Rencontres'], ['/rencontres/swipe/', 'Découvrir les profils'], ['/speed-dating/', 'Le Boudoir'], ['/abonnement/', 'Les formules'], ['/salon/', 'Les lives']] : [];
  return `<div class="tayri-reperes"><nav class="tayri-fil" aria-label="Fil d’Ariane"><a href="/">La Maison</a><span aria-hidden="true">/</span><span>${labels[univers]}</span></nav>${liens.length ? `<nav class="tayri-rubriques" aria-label="${boutique ? 'Les rayons de la boutique' : 'Les parcours de rencontre'}">${liens.map(([href, label]) => `<a href="${href}"${href === p ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>` : ''}</div>`;
}

// Barre du bas sur téléphone, comme sur la maquette de Lamia (22 nov. 2026) : 4 onglets d'application.
// Boutique et Notre couple restent dans le menu du haut.
const BARRE_APPLI = [
  { id: 'accueil', href: '/', label: 'Accueil', icon: 'house' },
  { id: 'messages', href: '/mon-espace/#discussion', label: 'Messages', icon: 'message-circle' },
  { id: 'decouvrir', href: '/rencontres/swipe/', label: 'Découvrir', icon: 'compass' },
  { id: 'compte', href: '/mon-espace/', label: 'Moi', icon: 'compte' },
];
export function navigationTayri(path, { mobile = false } = {}) {
  if (mobile) {
    const ici = String(path || '').replace(/\/+$/, '');
    const actif = ici === '' || ici === '/index.html' ? 'accueil' : /^\/rencontres\/swipe/.test(ici) ? 'decouvrir' : /^\/mon-espace/.test(ici) ? 'compte' : '';
    return BARRE_APPLI.map(({ id, href, label, icon }) => {
      const compte = id === 'compte' ? ' data-barre-compte data-barre-messages' : '';
      const point = id === 'compte' ? '<i data-barre-point hidden></i>' : '';
      return `<a href="${href}"${compte}${id === actif ? ' aria-current="page"' : ''}><svg class="ico" aria-hidden="true"><use href="/icones.svg#${icon}"/></svg><b>${label}</b>${point}</a>`;
    }).join('\n');
  }
  const active = rubriqueTayri(path);
  return NAVIGATION_TAYRI.map(({ id, href, label, icon }) => {
    const current = id === active ? ' aria-current="page"' : '';
    const account = id === 'compte' ? mobile ? ' data-barre-compte data-barre-messages' : ' class="account-link" data-account-link' : '';
    const text = id === 'compte' ? mobile ? `<b>${label}</b><i data-barre-point hidden></i>` : `<span data-account-texte>${label}</span>` : `<span>${label}</span>`;
    return `<a href="${href}"${account}${current}><svg class="ico" aria-hidden="true"><use href="/icones.svg#${icon}"/></svg>${text}</a>`;
  }).join('\n');
}

export function accueilTayri({ apercus = '', debat = '', dossier = '' } = {}) {
  const texte = valeur => String(valeur).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  return `<section class="tayri-accueil lamia-communaute" id="lamia-tayri" aria-labelledby="tayri-titre">
  <div class="tayri-accueil-contenu">
    <div class="lamia-communaute-hero lamia-communaute-hero-immersive">
      <figure class="lamia-communaute-portrait lamia-communaute-film" data-video-accueil><video id="lamia-video-accueil" autoplay muted loop playsinline preload="none" poster="/videos/tayri-terrasse-paris-v4-poster.jpg" width="1344" height="768" aria-label="Un homme et une femme kabyles d’une trentaine d’années échangent à une terrasse parisienne. Elle porte des bijoux kabyles argentés et lui une chaîne au symbole amazigh. Animation sans son." tabindex="-1"><source data-src="/videos/tayri-terrasse-paris-v4.mp4" type="video/mp4"><img src="/videos/tayri-terrasse-paris-v4-poster.jpg" alt="Deux adultes à une terrasse parisienne, avec des bijoux kabyles et une chaîne au symbole amazigh" width="1344" height="768"></video><button class="lamia-video-pause" type="button" data-video-pause aria-controls="lamia-video-accueil" aria-label="Mettre l’animation d’accueil en pause" hidden>Pause</button><figcaption>Scène de démonstration · TAYRI</figcaption></figure>
      <div class="lamia-communaute-texte">
        <p class="accueil-badge"><span data-badge-inscrits hidden><b data-badge-nombre></b> <span>profils inscrits</span> <span aria-hidden="true">•</span> </span><span>France, Europe, Canada, États-Unis, Golfe, Algérie</span></p>
        <h1 id="tayri-titre">${texte(tayriCommunaute.titre)}</h1>
        <p class="lamia-communaute-repere">${texte(tayriCommunaute.sousTitre)}</p>
        <div class="lamia-communaute-actions"><a class="tayri-action" href="/rencontres/#confier">Créer ma fiche gratuite (2 min)</a><a class="tayri-action tayri-action-connexion" href="/mon-espace/" data-accueil-connexion>Se connecter</a><a class="lamia-communaute-decouvrir" href="/dossier-diaspora/">Découvrir le Dossier Diaspora <span aria-hidden="true">›</span></a></div>
      </div>
    </div>
    <ul class="accueil-confiance" aria-label="Nos engagements"><li>Zéro photo publique</li><li>Anonyme jusqu’au match</li><li>Examiné par Lamia</li></ul>
    ${debat}
    <section class="lamia-communaute-apercus" aria-label="Les annonces anonymes de TAYRI">${apercus || '<p><a href="/rencontres/#profils-anonymes">Voir les annonces anonymes</a></p>'}</section>
    ${dossier}
    <div class="lamia-communaute-origine">
      <p class="lamia-communaute-recit"><strong>Rencontre kabyle sérieuse, en vue du mariage.</strong> ${texte(tayriCommunaute.intro)}</p>
    </div>
    <nav class="lamia-communaute-parcours" id="decouvrir-tayri" aria-label="Découvrir les trois parcours TAYRI">
      <a class="lamia-communaute-parcours-carte" href="/rencontres/"><h2>Rencontres</h2><p>Chaque nouveau profil est examiné avant publication.</p><span>Découvrir les rencontres <span aria-hidden="true">›</span></span></a>
      <a class="lamia-communaute-parcours-carte" href="/salon/"><h2 id="tayri-live-titre">Live mariage</h2><p>${LIVE_REPERE}</p><span>Rejoindre le live <span aria-hidden="true">›</span></span></a>
      <a class="lamia-communaute-parcours-carte" href="/agence-matrimoniale/"><h2 id="tayri-agence-titre">L’agence matrimoniale</h2><p>Rendez-vous découverte offert : 20 minutes en visio. Dès 790 €.</p><span>Découvrir l’agence <span aria-hidden="true">›</span></span></a>
    </nav>
    ${liensChainesLamia({ accueil: true })}
    <div class="lamia-communaute-informations">${compteUniqueHtml()}${tarifsParcoursHtml()}</div>
    <nav class="lamia-communaute-secondaire" aria-label="Les autres espaces TAYRI"><a href="/espace-couple/">Déjà en couple ? Découvre votre espace à deux</a><a id="tayri-boutique-titre" href="/boutique/">La boutique</a><a href="/mon-espace/">J’ai déjà un compte</a></nav>
  </div>
</section>`;
}

// Les pages autonomes gardent leurs scripts, leurs contrôles et leur ambiance de salle.
export function habillerPageStatique(html, { version = '' } = {}) {
  if (!/<html\b/i.test(html) || !/<body\b/i.test(html)) return html;
  const admin = /<title>[^<]*(Tableau de bord|Pilotage|Sécurité &|Maîtresse du bal|Soirées|Administration)/i.test(html);
  let result = html.replace(/<body([^>]*)>/i, (_, attrs) => {
    const classes = `tayri-shell tayri-autonome${admin ? ' tayri-administration' : ''}`;
    return /\bclass="/.test(attrs) ? `<body data-tayri-univers="outil"${attrs.replace(/class="([^"]*)"/, (_m, old) => `class="${old} ${classes}"`)}>` : `<body data-tayri-univers="outil" class="${classes}"${attrs}>`;
  });
  const style = `<link rel="stylesheet" href="/assets/tayri.css${version ? `?v=${version}` : ''}">`;
  if (!result.includes('/assets/tayri.css')) result = result.replace(/<\/head>/i, `${style}\n</head>`);
  const brand = `<nav class="tayri-raccourcis-outil" aria-label="Navigation TAYRI"><a class="tayri-marque-outil" href="/"><img src="/images/marque/tayri-coeur.webp" width="32" height="32" alt="">TAYRI</a><a href="/boutique/">Boutique</a><a href="/mon-espace/">Mon espace</a></nav>`;
  return result.replace(/(<body[^>]*>)/i, `$1\n${brand}`);
}
