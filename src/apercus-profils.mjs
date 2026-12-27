// Rendu de l'aperçu : seules les données de la projection publique sont utilisées.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
export const CLE_RECHERCHE = 'lfb-cherche';
export const CLE_INTENTION = 'lfb-profil-cherche';
export const REASSURANCE_INTERET = 'Crée ton compte TAYRI gratuitement pour poursuivre. Aucun intérêt n’est envoyé à cette personne à ce stade. Tu pourras confirmer ton choix après la validation de ton profil.';

export function selectionApercus(annonces, genre, passes = new Set(), limite = 6) {
  if (!['femme', 'homme'].includes(genre)) return [];
  return (Array.isArray(annonces) ? annonces : []).filter((a) => a.genre === genre && a.examine === true && !passes.has(a.ref)).slice(0, limite);
}

export function carteApercu(a) {
  const femme = a.genre === 'femme';
  return `<article class="apercu-carte" data-apercu-ref="${esc(a.ref)}">
    <img class="apercu-avatar" src="/images/outil/avatar-anonyme.svg" alt="Avatar illustré : silhouette anonyme, aucune photo personnelle" width="80" height="80" loading="lazy">
    <h3>${femme ? 'Une femme' : 'Un homme'}, ${esc(a.age)} ans</h3>
    <p class="apercu-pays">${esc(a.pays)}</p>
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
