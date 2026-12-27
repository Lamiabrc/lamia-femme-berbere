// Le menu de gauche du tableau de bord, repris sur les autres pages d'administration (ordinateur seulement).
// Même structure que le menu du tableau de bord (8 déc. 2026) : Aujourd'hui, Membres, Live, Ventes, Soirées, Suivi.
(() => {
  if (window.self !== window.top || document.body.classList.contains('cl-integre')) return;
  const T = '/tableau-de-bord#';
  // Console simplifiée (Lamia, 27 déc. 2026) : même menu que le tableau de bord.
  const MENU = [
    [null, [[T + 'accueil', 'Aujourd’hui', 'house'], ['/confidences-lamia/', 'Messages', 'message-circle'], [T + 'comptes', 'Membres', 'user'], [T + 'fiches', 'Fiches du live', 'live', 1]]],
    ['Matchs', [[T + 'rencontres', 'À valider', 'circle-check', 1], [T + 'activite', 'Matchs en cours', 'heart', 1], [T + 'profils-lamia', 'Profils par Lamia', 'handshake', 1]]],
    [null, [[T + 'match-direct', 'Live', 'live']]],
    ['Ventes', [[T + 'ventes', 'Ventes', 'credit-card', 1], [T + 'produits', 'Boutique', 'gift', 1], [T + 'agence', 'Agence matrimoniale', 'gem', 1]]],
    [null, [[T + 'soirees', 'Soirées', 'ticket']]],
    ['Suivi', [[T + 'application', 'Journal', 'file-text'], [T + 'alertes', 'Signalements', 'flag']]],
  ];
  // La page « Matchs et validations » des Confidences compte pour elle-même ; les autres pages sont rangées sous « Soirées ».
  const ici = () => {
    const p = location.pathname.replace(/\/$/, '');
    if (p === '/confidences-lamia') return location.hash.startsWith('#annonces') ? T + 'rencontres' : '/confidences-lamia/';
    if (/^\/admin-(bal|soirees)/.test(p)) return T + 'soirees';
    return '';
  };
  const css = `
@media (min-width:1100px){
 body.ma-avec{padding-left:232px!important}
 .ma-menu{position:fixed;inset:0 auto 0 0;width:232px;box-sizing:border-box;z-index:60;display:flex;flex-direction:column;gap:12px;padding:18px 12px;background:#fff;border-right:1px solid #d8e1ef;overflow-y:auto;font:600 14px/1.3 'DM Sans',system-ui,sans-serif}
 .ma-marque{display:flex;align-items:center;gap:8px;padding:0 6px;color:#23304b;text-decoration:none;font-size:17px}
 .ma-marque img{border-radius:50%}
 .ma-marque em{display:block;font-size:12px;color:#6b43a8;font-weight:400}
 .ma-menu nav{display:flex;flex-direction:column;gap:2px}
 .ma-menu nav a{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;color:#23304b;text-decoration:none}
 .ma-menu nav a:hover{background:#f3f5fb}
 .ma-menu nav a[aria-current=page]{background:#e6edfa;color:#273b80}
 .ma-ico{width:16px;height:16px;flex:none;color:#6b43a8}
 .ma-menu nav a.ma-sous{padding-left:22px;font-weight:500}
 .ma-groupe{margin:12px 0 2px;padding:0 12px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#8a93a8}
}
@media (max-width:1099px){.ma-menu{display:none}}`;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const m = document.createElement('aside'); m.className = 'ma-menu'; m.setAttribute('aria-label', 'Menu du tableau de bord');
  const lien = ([h, t, i, sous]) => `<a href="${h}" data-ma="${h}"${sous ? ' class="ma-sous"' : ''}><svg class="ma-ico" aria-hidden="true"><use href="/icones.svg#${i}"/></svg>${t}</a>`;
  m.innerHTML = `<a class="ma-marque" href="/tableau-de-bord"><img src="/images/marque/tayri-coeur.webp" width="40" height="40" alt=""><span>La Maison<em>· tableau de bord</em></span></a>
    <nav>${MENU.map(([g, l]) => (g ? `<p class="ma-groupe">${g}</p>` : '') + l.map(lien).join('')).join('')}</nav>`;
  const marquer = () => { const c = ici(); m.querySelectorAll('[data-ma]').forEach((a) => { if (a.dataset.ma === c) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }); };
  marquer(); addEventListener('hashchange', marquer);
  document.body.classList.add('ma-avec'); document.body.prepend(m);
})();
