// Le tag AdSense déploie le message Google publié et respecte ses signaux TCF.
// Le choix Analytics/Meta « lfb-cookies » ne vaut pas accord pour ces annonces.
(function publicites() {
  const bloc = document.querySelector('[data-publicite]');
  if (!bloc) return;

  let versionPlay = Boolean(window.LFB_PLAY)
    || new URLSearchParams(location.search).get('source') === 'play'
    || document.referrer.startsWith('android-app://');
  try { versionPlay = versionPlay || localStorage.getItem('lfb-version-play') === '1'; } catch { /* stockage indisponible */ }
  const accueil = /^\/(?:en\/|ar\/|kab\/)?$/.test(location.pathname);
  const domaine = /^(?:www\.)?lamia-femme-berbere\.com$/.test(location.hostname);
  if (!accueil || !domaine || versionPlay) { bloc.remove(); return; }

  const annonce = bloc.querySelector('.adsbygoogle');
  if (!annonce) { bloc.remove(); return; }
  const observation = new MutationObserver(() => {
    const statut = annonce.getAttribute('data-ad-status');
    if (statut === 'unfilled') retirer();
    else if (statut === 'filled') observation.disconnect();
  });
  function retirer() {
    observation.disconnect();
    bloc.remove();
  }
  observation.observe(annonce, { attributes: true, attributeFilter: ['data-ad-status'] });

  // Le lien reste caché tant que l'API du message Google n'est pas disponible.
  // Cette file prépare uniquement les callbacks : elle ne charge pas une autre CMP.
  const choix = bloc.querySelector('[data-publicite-consentement]');
  window.googlefc = window.googlefc || {};
  window.googlefc.callbackQueue = window.googlefc.callbackQueue || [];
  window.googlefc.callbackQueue.push({ CONSENT_API_READY: () => {
    if (choix && typeof window.googlefc.showRevocationMessage === 'function') choix.hidden = false;
  } });
  choix?.addEventListener('click', () => {
    window.googlefc.callbackQueue.push({ CONSENT_API_READY: () => {
      if (typeof window.googlefc.showRevocationMessage === 'function') window.googlefc.showRevocationMessage();
    } });
  });

  const tag = document.createElement('script');
  tag.async = true;
  tag.crossOrigin = 'anonymous';
  tag.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${annonce.dataset.adClient}`;
  tag.addEventListener('error', retirer, { once: true });
  document.head.appendChild(tag);
  try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { retirer(); }
})();
