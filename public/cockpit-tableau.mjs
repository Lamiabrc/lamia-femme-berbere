// Un seul chargement des chiffres à la fois, sans réafficher une réponse d'une ancienne session.
export const INTERVALLE_CHIFFRES = 5 * 60e3;

export function creerActualisationChiffres({ session, lire, afficher, informer, effacer = () => {}, maintenant = () => Date.now(), intervalle = INTERVALLE_CHIFFRES }) {
  let version = 0, enCours = null, sessionLue = null, calculeAt = null, prochaineLecture = 0;

  function reinitialiser() {
    version++;
    enCours = null; sessionLue = null; calculeAt = null; prochaineLecture = 0;
    effacer();
    informer({ etat: 'vide', calculeAt: null });
  }

  function actualiser({ forcer = false } = {}) {
    const autorisation = session();
    if (!autorisation) { reinitialiser(); return Promise.resolve(false); }
    if (sessionLue !== autorisation) {
      reinitialiser();
      sessionLue = autorisation;
    }
    if (enCours) return enCours.promesse;
    if (!forcer && calculeAt && maintenant() < prochaineLecture) return Promise.resolve(true);

    const demande = ++version;
    informer({ etat: 'chargement', calculeAt });
    const courante = () => demande === version && session() === autorisation;
    const promesse = Promise.resolve().then(() => lire(autorisation)).then((resultat) => {
      if (!courante()) return false;
      if (!resultat?.stats || typeof resultat.stats !== 'object' || Array.isArray(resultat.stats)
          || typeof resultat.calcule_at !== 'string' || !Number.isFinite(Date.parse(resultat.calcule_at))) throw new Error('chiffres_invalides');
      afficher(resultat.stats);
      calculeAt = resultat.calcule_at;
      prochaineLecture = Math.min(maintenant() + intervalle, Date.parse(calculeAt) + intervalle);
      informer({ etat: 'pret', calculeAt });
      return true;
    }).catch(() => {
      if (courante()) informer({ etat: 'erreur', calculeAt });
      return false;
    }).finally(() => {
      if (enCours?.demande === demande) enCours = null;
    });
    enCours = { demande, promesse };
    return promesse;
  }

  return { actualiser, reinitialiser };
}
