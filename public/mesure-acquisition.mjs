// Contrat commun navigateur/serveur : des catégories, jamais les champs du formulaire.
export const EVENEMENTS_MESURE = Object.freeze([
  'temps', 'clic_reserver', 'inscription_bal', 'precommande', 'paiement_ouvert', 'achat',
  'clic_boutique', 'clic_produit', 'entree_bal', 'test_camera', 'clic_payer', 'payer_sans_cgv',
  'payer_contact_invalide', 'paiement_erreur', 'inscription_etape_1', 'inscription_etape_2',
  'inscription_etape_3', 'annonce_deposee', 'inscription_engagement', 'interet_profil',
  'recherche_profil', 'debat_vote', 'swipe_invite_coeur', 'swipe_interesse', 'abonnement',
  'fiche_parcours_ouvert', 'fiche_infos_confirmees', 'fiche_email_valide', 'fiche_acces_confirme',
  'fiche_photos_ouvertes', 'fiche_activation_confirmee', 'parcours_libre_choisi', 'parcours_lamia_choisi',
]);
const SOURCES = new Set(['direct', 'interne', 'autre', 'tiktok', 'facebook', 'instagram', 'youtube', 'google', 'bing', 'whatsapp', 'snapchat', 'live', 'live-tiktok', 'app', 'play', 'fiche-live']);
const CAMPAGNES = new Set(['parcours_7j']);
const CONTENUS = new Set(['choix', 'video_1', 'video_2', 'video_3', 'video_4', 'video_5', 'live_a', 'live_b']);
export const evenementMesure = (v) => typeof v === 'string' && EVENEMENTS_MESURE.includes(v) ? v : null;
export const domaineMesure = (h) => /^(www\.)?(lamia-femme-berbere\.com|tayri\.app)$/i.test(String(h || ''));
export function sourceMesure(ref = '', utm = '') {
  const source = typeof utm === 'string' ? utm.toLowerCase() : '';
  if (SOURCES.has(source)) return source;
  let host;
  try { host = new URL(ref).hostname.toLowerCase(); } catch { return 'direct'; }
  if (domaineMesure(host) || host.endsWith('.vercel.app')) return 'interne';
  const reseaux = [['tiktok', 'tiktok.com'], ['facebook', 'facebook.com'], ['facebook', 'fb.com'], ['instagram', 'instagram.com'], ['youtube', 'youtube.com'], ['youtube', 'youtu.be'], ['bing', 'bing.com'], ['whatsapp', 'whatsapp.com'], ['whatsapp', 'wa.me'], ['snapchat', 'snapchat.com']];
  for (const [nom, domaine] of reseaux) if (host === domaine || host.endsWith(`.${domaine}`)) return nom;
  if (/^(www\.)?google\.(com|fr|dz|ca|co\.uk)$/.test(host)) return 'google';
  return 'autre';
}
export function cheminMesure(v) {
  if (typeof v !== 'string' || !v.startsWith('/') || v.startsWith('//')) return null;
  const path = v.split(/[?#]/, 1)[0];
  if (!/^\/[a-zA-Z0-9_./-]*$/.test(path) || path.includes('..')) return null;
  return path.replace(/\/\d+(?=\/|$)/g, '/_id').slice(0, 200);
}
export function campagneMesure(search = '') {
  const q = new URLSearchParams(search), source = q.get('utm_source')?.toLowerCase();
  return {
    ...(SOURCES.has(source) ? { campaign_source: source } : {}),
    ...(['organic_social', 'social', 'live'].includes(q.get('utm_medium')) ? { campaign_medium: q.get('utm_medium') } : {}),
    ...(CAMPAGNES.has(q.get('utm_campaign')) ? { campaign_name: q.get('utm_campaign') } : {}),
    ...(CONTENUS.has(q.get('utm_content')) ? { campaign_content: q.get('utm_content') } : {}),
  };
}
// Aucun tag tiers sur un lien personnel, un espace privé ou un retour de paiement.
export const pagePriveeMesure = (path) => /^\/(?:en\/|ar\/|kab\/)?(rencontres\/(confirmer|visio)|speed-dating\/(bal|salle|souhaits|merci)|mon-espace|notre-couple|confidences|abonnement\/merci|commande\/merci|suppression-compte|agence-matrimoniale\/contrat)(\/|$)/.test(path || '');
export function tagsTiersAutorises({ pathname, search = '', hash = '' }) {
  if (pagePriveeMesure(pathname) || !['', '#parcours'].includes(hash)) return false;
  const q = new URLSearchParams(search), campagne = campagneMesure(search), cles = { utm_source: 'campaign_source', utm_medium: 'campaign_medium', utm_campaign: 'campaign_name', utm_content: 'campaign_content' };
  return [...q].every(([k, v]) => q.getAll(k).length === 1 && cles[k] && campagne[cles[k]] === v);
}
// Le pixel calcule lui-même ses URL : ne pas le charger s'il pourrait lire un lien personnel.
export function pixelMesureAutorise(page, referrer = '') {
  if (!tagsTiersAutorises(page) || page.search || page.hash) return false;
  try { const r = new URL(referrer); if (r.search || r.hash || pagePriveeMesure(r.pathname)) return false; } catch { /* pas de referrer */ }
  return true;
}
export function configurationMesure({ origin, pathname, search = '', referrer = '' }) {
  const path = cheminMesure(pathname) || '/autre/';
  let ref = '';
  try { const r = new URL(referrer); if (['https:', 'http:'].includes(r.protocol) && !['autre', 'direct'].includes(sourceMesure(referrer))) ref = r.origin; } catch { /* aucune URL brute */ }
  return { page_location: `${origin}${path}`, page_referrer: ref, page_title: 'TAYRI', ...campagneMesure(search) };
}
