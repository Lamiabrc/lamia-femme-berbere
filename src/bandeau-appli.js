// Bandeau discret « garde TAYRI sur ton téléphone » (1er janv. 2027) : mobile seulement, après l'écran d'accueil,
// jamais dans l'appli déjà installée ni dans la version Google Play. Fermé, il ne revient pas avant 30 jours.
(() => {
  const CLE = 'tayri-bandeau-ferme', PLAY = 'https://play.google.com/store/apps/details?id=com.lamiafemmeberbere.lfb';
  const ua = navigator.userAgent;
  const ios = /iPhone|iPod/i.test(ua), android = /Android/i.test(ua);
  if (!ios && !android) return;
  if (window.LFB_PLAY || navigator.standalone === true || matchMedia('(display-mode: standalone)').matches) return;
  try { if (Date.now() - Number(localStorage.getItem(CLE) || 0) < 30 * 864e5) return; } catch { /* stockage indisponible : on l'affiche */ }
  const actions = document.querySelector('.lamia-communaute-actions');
  if (!actions || !('IntersectionObserver' in window)) return;
  // Le navigateur interne de TikTok, Instagram ou Facebook ne sait pas ajouter à l'écran d'accueil.
  const dansAppli = /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Bytedance|Snapchat/i.test(ua) || (ios && !/Safari\//.test(ua));
  const b = document.createElement('aside');
  b.className = 'bandeau-appli'; b.setAttribute('aria-label', 'Installer TAYRI'); b.hidden = true;
  const texte = android ? '<strong>TAYRI est sur Google Play.</strong>'
    : dansAppli ? '<strong>Sur iPhone ?</strong> <span>Ouvre d’abord cette page dans Safari pour installer TAYRI.</span>'
      : '<strong>Sur iPhone ?</strong> <span>Touche Partager, puis « Sur l’écran d’accueil », pour utiliser TAYRI comme une vraie application.</span>';
  const action = android ? `<a class="bandeau-appli-action" href="${PLAY}" target="_blank" rel="noopener">Installer</a>`
    : '<button type="button" class="bandeau-appli-action" data-installer-bouton>Voir comment</button>';
  b.innerHTML = `<img src="/images/marque/tayri-icone-192.png" width="36" height="36" alt=""><p>${texte}</p>${action}<button type="button" class="bandeau-appli-fermer" aria-label="Fermer">×</button>`;
  document.body.append(b);
  b.querySelector('.bandeau-appli-fermer').addEventListener('click', () => {
    vue.disconnect(); b.remove();
    try { localStorage.setItem(CLE, String(Date.now())); } catch { /* stockage indisponible */ }
  });
  const vue = new IntersectionObserver(([e]) => { b.hidden = e.isIntersecting || e.boundingClientRect.top > innerHeight / 2; }, { rootMargin: '-100px 0px 0px 0px' });
  vue.observe(actions);
})();
