// Préparation AdSense : activer seulement après l'approbation du site et la
// finalisation du message de consentement Google dans « Confidentialité et messages ».
export const PUBLICITES = Object.freeze({
  active: false,
  client: 'ca-pub-5154974143473189',
  blocAccueil: '3712748671',
});

// Liste volontairement limitée à l'accueil public. Le gabarit commun sert aussi
// aux profils, aux discussions et aux paiements : ces pages restent exclues.
export function publicitePourPage(path, { noindex = false, active = PUBLICITES.active } = {}) {
  if (!active || noindex || path !== '/') return '';
  return `<aside class="tayri-publicite" aria-label="Publicité" data-publicite>
  <p class="tayri-publicite-label">Publicité</p>
  <ins class="adsbygoogle" style="display:block" data-ad-client="${PUBLICITES.client}" data-ad-slot="${PUBLICITES.blocAccueil}" data-ad-format="auto" data-full-width-responsive="true"></ins>
  <button type="button" class="tayri-publicite-choix" data-publicite-consentement hidden>Gérer mes choix publicitaires</button>
</aside>`;
}
