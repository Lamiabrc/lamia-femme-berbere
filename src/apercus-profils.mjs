// Rendu de l'aperçu : seules les données de la projection publique sont utilisées.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
export const CLE_RECHERCHE = 'lfb-cherche';
export const CLE_INTENTION = 'lfb-profil-cherche';
export const REASSURANCE_INTERET = 'Crée ton compte TAYRI gratuitement pour poursuivre. Aucun intérêt n’est envoyé à cette personne à ce stade. Tu pourras confirmer ton choix après la validation de ton profil.';

export function selectionApercus(annonces, genre, passes = new Set(), limite = 6) {
  if (!['femme', 'homme'].includes(genre)) return [];
  return (Array.isArray(annonces) ? annonces : []).filter((a) => a.genre === genre && a.examine === true && !passes.has(a.ref)).slice(0, limite);
}

// Onglets par zone de résidence. Le Maghreb hors Algérie et les pays non listés restent dans « Tous ».
export const ZONES = [['tous', 'Tous'], ['europe', 'France & Europe'], ['canada', 'Canada / Montréal'], ['usa', 'États-Unis'], ['golfe', 'Golfe'], ['algerie', 'Algérie']];
const sansAccents = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const ZONE_DES_PAYS = new Map([
  ...['france', 'belgique', 'suisse', 'luxembourg', 'allemagne', 'pays-bas', 'royaume-uni', 'irlande', 'espagne', 'portugal', 'italie', 'autriche', 'suede', 'norvege', 'danemark', 'finlande', 'pologne', 'europe', 'europe (autre pays)'].map((p) => [p, 'europe']),
  ['canada', 'canada'], ['usa', 'usa'], ['etats-unis', 'usa'], ['algerie', 'algerie'],
  ...['emirats arabes unis', 'qatar', 'arabie saoudite', 'koweit', 'bahrein', 'oman'].map((p) => [p, 'golfe']),
]);
export const zoneDuPays = (pays) => ZONE_DES_PAYS.get(sansAccents(pays)) || '';
export const dansZone = (pays, zone) => !zone || zone === 'tous' || zoneDuPays(pays) === zone;
export const ongletsZones = (actif = 'tous') => `<div class="zones-onglets" role="group" aria-label="Où vit la personne ?">${ZONES.map(([id, nom]) => `<button type="button" data-zone="${id}" aria-pressed="${id === actif}">${esc(nom)}</button>`).join('')}</div>`;

// « #402 », « TAYRI-402 », « n° 402 » ou « 402 » : le même profil.
export function numeroProfil(valeur) {
  const m = /^(?:#|n[°o]?\s*)?\s*(?:tayri[\s-]*)?#?\s*(\d{1,10})$/i.exec(String(valeur ?? '').trim());
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

// Accueil, avant tout choix : femmes et hommes en alternance, pays variés d'abord. Uniquement de vrais profils examinés.
export function selectionVitrine(annonces, passes = new Set(), limite = 3) {
  const reste = (Array.isArray(annonces) ? annonces : []).filter((a) => a.examine === true && !passes.has(a.ref));
  const choix = [], pays = new Set();
  while (choix.length < limite && reste.length) {
    const genre = choix.length % 2 ? 'homme' : 'femme';
    let i = reste.findIndex((a) => a.genre === genre && !pays.has(a.pays));
    if (i < 0) i = reste.findIndex((a) => a.genre === genre);
    if (i < 0) i = 0;
    const [a] = reste.splice(i, 1); pays.add(a.pays); choix.push(a);
  }
  return choix;
}

export function carteVitrine(a) {
  return `<article class="apercu-carte vitrine-carte" data-apercu-ref="${esc(a.ref)}">
    <img class="apercu-avatar" src="/images/outil/avatar-anonyme.svg" alt="" width="52" height="52" loading="lazy">
    <div><h3>#TAYRI-${esc(a.ref)}</h3><p><span class="vitrine-bloc"><span>${a.genre === 'femme' ? 'Femme' : 'Homme'}</span>, ${esc(a.age)} <span>ans</span></span> <span class="vitrine-bloc">• <span>${esc(a.pays)}</span></span></p>${a.projet ? `<p class="vitrine-projet">${esc(a.projet)}</p>` : ''}<p class="vitrine-examen">Profil examiné par Lamia</p></div>
    <button type="button" class="po-btn" data-apercu-interet="${esc(a.ref)}" aria-describedby="vitrine-titre">Dire Oui</button>
  </article>`;
}

export function carteApercu(a) {
  const femme = a.genre === 'femme';
  return `<article class="apercu-carte" data-apercu-ref="${esc(a.ref)}">
    <img class="apercu-avatar" src="/images/outil/avatar-anonyme.svg" alt="Avatar illustré : silhouette anonyme, aucune photo personnelle" width="80" height="80" loading="lazy">
    <h3>${femme ? 'Une femme' : 'Un homme'}, ${esc(a.age)} ans</h3>
    <p class="apercu-pays">${esc(a.pays)}</p>
    ${a.projet ? `<p class="apercu-projet">${esc(a.projet)}</p>` : ''}
    <p class="apercu-presentation">Une démarche de rencontre sérieuse, en vue du mariage.</p>
    <p class="apercu-examen">Profil examiné par Lamia${a.identite_verifiee === true ? ' · Identité vérifiée' : ''}</p>
    <p class="apercu-reference">Annonce n° ${esc(a.ref)}</p>
    <div class="apercu-actions"><button type="button" class="po-btn-verre" data-apercu-passer="${esc(a.ref)}"><span aria-hidden="true">×</span> Passer</button><button type="button" class="po-btn" data-apercu-interet="${esc(a.ref)}"><span aria-hidden="true">♡</span> Intéressé(e)</button></div>
  </article>`;
}

export function compteApercus(annonces, genre) {
  const n = (Array.isArray(annonces) ? annonces : []).filter((a) => a.genre === genre && a.examine === true).length;
  if (!['femme', 'homme'].includes(genre)) return 'Choisis qui tu souhaites rencontrer pour voir les annonces.';
  return `${n} annonce${n > 1 ? 's' : ''} publique${n > 1 ? 's' : ''} autorisée${n > 1 ? 's' : ''} ${genre === 'femme' ? 'de femme' : 'd’homme'}${n > 1 ? 's' : ''} disponible${n > 1 ? 's' : ''}.${n < 6 ? ' Nous montrons le nombre réel, sans profil fictif.' : ''}`;
}
