// Version Google Play de l'appli : abonnements et places ne s'y achètent pas (règle de Google sur les paiements).
// Elle s'ouvre sur /?source=play ; l'onglet de l'appli s'en souvient ensuite. Le site et l'appli installée depuis le site ne changent pas.
(function () {
  var cle = 'lfb-version-play', play = false;
  try {
    // Mémoire de l'onglet seulement (15 déc. 2026) : sur Android, l'appli Play et Chrome partagent le stockage du site ;
    // avec localStorage, ouvrir une fois la version Play cachait ensuite les formules dans Chrome et l'appli installée.
    localStorage.removeItem(cle);
    if (/[?&]source=play\b/.test(location.search) || document.referrer.indexOf('android-app://') === 0) sessionStorage.setItem(cle, '1');
    play = sessionStorage.getItem(cle) === '1';
  } catch (e) { /* stockage indisponible : version normale */ }
  if (!play) return;
  window.LFB_PLAY = true;
  // Testeur Google Play : on note une fois qu'il a ouvert la version Play (donc qu'il l'a installée).
  try {
    var jeton = (JSON.parse(localStorage.getItem('sb-tybwvxinigahhntfeeur-auth-token') || 'null') || {}).access_token;
    if (jeton && !localStorage.getItem('lfb-play-vu')) {
      fetch('/api/confidences', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jeton }, body: JSON.stringify({ action: 'testeur_play_vu' }) })
        .then(function (r) { if (r.ok) localStorage.setItem('lfb-play-vu', '1'); }).catch(function () {});
    }
  } catch (e) { /* */ }
  document.documentElement.classList.add('version-play');
  if (/^\/(en\/)?abonnement(-merci)?\/?/.test(location.pathname)) { location.replace('/mon-espace/'); return; }
  // Tout lien vers les formules disparaît, avec sa phrase ou sa carte.
  var masquer = function (racine) {
    if (!racine.querySelectorAll) return;
    racine.querySelectorAll('.abo-grille').forEach(function (g) {
      [g, g.previousElementSibling, g.previousElementSibling && g.previousElementSibling.previousElementSibling].forEach(function (x) {
        if (x && (x === g || x.matches('.annonces-titre, .annonces-sous'))) x.style.display = 'none';
      });
    });
    racine.querySelectorAll('a[href*="/abonnement"]').forEach(function (a) {
      var bloc = a.closest('li, p, .po-actions') || a;
      bloc.hidden = true; bloc.style.display = 'none';
    });
  };
  var lancer = function () {
    masquer(document);
    new MutationObserver(function (l) { l.forEach(function (m) { m.addedNodes.forEach(masquer); }); }).observe(document.documentElement, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lancer); else lancer();
})();
